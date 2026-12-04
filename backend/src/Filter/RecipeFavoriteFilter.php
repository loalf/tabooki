<?php

declare(strict_types=1);

namespace App\Filter;

use ApiPlatform\Doctrine\Common\Filter\OpenApiFilterTrait;
use ApiPlatform\Doctrine\Orm\Filter\FilterInterface;
use ApiPlatform\Doctrine\Orm\Util\QueryNameGeneratorInterface;
use ApiPlatform\Metadata\BackwardCompatibleFilterDescriptionTrait;
use ApiPlatform\Metadata\OpenApiParameterFilterInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\Metadata\Parameter;
use App\Entity\LibraryEntry;
use App\Entity\User;
use Doctrine\ORM\QueryBuilder;
use Symfony\Bundle\SecurityBundle\Security;

/**
 * `?favorite=true` (or false): the household's favourites, or the rest. Favourites are each
 * household's (LibraryEntry), so a pack recipe can be one household's and not another's.
 */
final class RecipeFavoriteFilter implements FilterInterface, OpenApiParameterFilterInterface
{
    use BackwardCompatibleFilterDescriptionTrait;
    use OpenApiFilterTrait;

    public function __construct(private readonly ?Security $security = null)
    {
    }

    public function apply(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass, ?Operation $operation = null, array $context = []): void
    {
        $parameter = $context['parameter'] ?? null;
        $user = $this->security?->getUser();
        if (!$parameter instanceof Parameter || !$user instanceof User) {
            return;
        }
        $favorite = filter_var($parameter->getValue(), \FILTER_VALIDATE_BOOL, \FILTER_NULL_ON_FAILURE);
        if (null === $favorite) {
            return;
        }

        $alias = $queryBuilder->getRootAliases()[0];
        $entry = $queryNameGenerator->generateJoinAlias('favorite');
        $household = $queryNameGenerator->generateParameterName('household');
        $value = $queryNameGenerator->generateParameterName('favorite');
        $queryBuilder
            ->andWhere(\sprintf('EXISTS (SELECT 1 FROM %1$s %2$s WHERE %2$s.recipe = %3$s AND %2$s.household = :%4$s AND %2$s.favorite = :%5$s)', LibraryEntry::class, $entry, $alias, $household, $value))
            ->setParameter($household, $user->getHousehold()->getId(), 'uuid')
            ->setParameter($value, $favorite);
    }
}
