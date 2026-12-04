<?php

declare(strict_types=1);

namespace App\Doctrine;

use ApiPlatform\Doctrine\Orm\Extension\QueryCollectionExtensionInterface;
use ApiPlatform\Doctrine\Orm\Extension\QueryItemExtensionInterface;
use ApiPlatform\Doctrine\Orm\Util\QueryNameGeneratorInterface;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\Operation;
use App\Entity\HouseholdOwned;
use App\Entity\LibraryEntry;
use App\Entity\MealPlanEntry;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Enum\LibraryEntryState;
use App\Enum\PackRecipeStatus;
use App\Enum\PackStatus;
use App\Security\CurrentHousehold;
use Doctrine\ORM\QueryBuilder;

/**
 * Every API query on household-owned data only sees the signed-in user's household.
 * Items of other households answer 404, and IRIs pointing at them don't resolve.
 */
final readonly class HouseholdExtension implements QueryCollectionExtensionInterface, QueryItemExtensionInterface
{
    public function __construct(private CurrentHousehold $current)
    {
    }

    public function applyToCollection(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass, ?Operation $operation = null, array $context = []): void
    {
        if (Recipe::class === $resourceClass) {
            $this->library($queryBuilder, $queryNameGenerator, item: false);

            return;
        }
        $this->restrict($queryBuilder, $queryNameGenerator, $resourceClass);
    }

    public function applyToItem(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass, array $identifiers, ?Operation $operation = null, array $context = []): void
    {
        if (Recipe::class === $resourceClass) {
            $this->library($queryBuilder, $queryNameGenerator, item: true, read: $operation instanceof Get);

            return;
        }
        $this->restrict($queryBuilder, $queryNameGenerator, $resourceClass);
    }

    /**
     * Recipes are the household's when they are in its library (its own, and those of the packs it
     * added): lists show those. One recipe can also be read when the household has hidden it or
     * left its pack but one of its meals still has it, so past menus keep opening. And only read
     * (not changed): any recipe of a published pack, so a pack's recipes open before it is added.
     */
    private function library(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, bool $item, bool $read = false): void
    {
        $household = $this->current->householdOrNull();
        if (null === $household) {
            $queryBuilder->andWhere('1 = 0');

            return;
        }
        $alias = $queryBuilder->getRootAliases()[0];
        $entry = $queryNameGenerator->generateJoinAlias('entry');
        $parameter = $queryNameGenerator->generateParameterName('household');
        $queryBuilder->setParameter($parameter, $household->getId(), 'uuid');
        if (!$item) {
            $visible = $queryNameGenerator->generateParameterName('visible');
            $queryBuilder
                ->innerJoin(LibraryEntry::class, $entry, 'WITH', \sprintf('%1$s.recipe = %2$s AND %1$s.household = :%3$s AND %1$s.state = :%4$s', $entry, $alias, $parameter, $visible))
                ->setParameter($visible, LibraryEntryState::Visible->value);

            return;
        }
        $meal = $queryNameGenerator->generateJoinAlias('meal');
        $plan = $queryNameGenerator->generateJoinAlias('plan');
        $condition = \sprintf(
            'EXISTS (SELECT 1 FROM %1$s %2$s WHERE %2$s.recipe = %3$s AND %2$s.household = :%4$s)
             OR EXISTS (SELECT 1 FROM %5$s %6$s JOIN %6$s.plan %7$s WHERE (%6$s.recipe = %3$s OR %6$s.side = %3$s) AND %7$s.household = :%4$s)',
            LibraryEntry::class, $entry, $alias, $parameter, MealPlanEntry::class, $meal, $plan,
        );
        if ($read) {
            $packRecipe = $queryNameGenerator->generateJoinAlias('packRecipe');
            $pack = $queryNameGenerator->generateJoinAlias('pack');
            $published = $queryNameGenerator->generateParameterName('published');
            $packPublished = $queryNameGenerator->generateParameterName('packPublished');
            $condition .= \sprintf(
                ' OR EXISTS (SELECT 1 FROM %1$s %2$s JOIN %2$s.pack %3$s WHERE %2$s.recipe = %4$s AND %2$s.status = :%5$s AND %3$s.status = :%6$s)',
                PackRecipe::class, $packRecipe, $pack, $alias, $published, $packPublished,
            );
            $queryBuilder->setParameter($published, PackRecipeStatus::Published->value)->setParameter($packPublished, PackStatus::Published->value);
        }
        $queryBuilder->andWhere($condition);
    }

    private function restrict(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass): void
    {
        if (!is_a($resourceClass, HouseholdOwned::class, true)) {
            return;
        }

        $household = $this->current->householdOrNull();
        if (null === $household) {
            $queryBuilder->andWhere('1 = 0');

            return;
        }

        $alias = $queryBuilder->getRootAliases()[0];
        $parameter = $queryNameGenerator->generateParameterName('household');
        $queryBuilder
            ->andWhere(\sprintf('%s.household = :%s', $alias, $parameter))
            ->setParameter($parameter, $household->getId(), 'uuid');
    }
}
