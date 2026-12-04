<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Library\RecipeChanges;
use App\Security\CurrentHousehold;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * Saves a recipe typed or edited by hand (see RecipeChanges for what follows). A household can't
 * edit a recipe that came with a pack: only what it made of it (favourite, rating, its note).
 *
 * @implements ProcessorInterface<Recipe, mixed>
 */
final readonly class RecipeProcessor implements ProcessorInterface
{
    public function __construct(
        private HouseholdOwnedProcessor $persist,
        private RecipeChanges $changes,
        private EntityManagerInterface $entityManager,
        private CurrentHousehold $current,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): mixed
    {
        $household = $this->current->household();
        if ($operation instanceof Patch && !$data->isOwnedBy($household)) {
            // A pack recipe is Tabooki's: the household only keeps what it made of it (its entry).
            if ($this->edited($data)) {
                throw new AccessDeniedHttpException('Recipes from a pack can\'t be edited: report what is wrong instead.');
            }
            $this->entityManager->flush();

            return $data;
        }
        $data->keepOriginalIfUntouched();
        $result = $this->persist->process($data, $operation, $uriVariables, $context);
        $this->changes->saved($data);

        return $result;
    }

    /** Whether the request changed the recipe itself (not only the household's entry for it). */
    private function edited(Recipe $recipe): bool
    {
        $unitOfWork = $this->entityManager->getUnitOfWork();
        $unitOfWork->computeChangeSets();
        if ([] !== $unitOfWork->getEntityChangeSet($recipe)) {
            return true;
        }
        foreach ([...$unitOfWork->getScheduledEntityInsertions(), ...$unitOfWork->getScheduledEntityUpdates(), ...$unitOfWork->getScheduledEntityDeletions()] as $entity) {
            if ($entity instanceof RecipeIngredient) {
                return true;
            }
        }

        return false;
    }
}
