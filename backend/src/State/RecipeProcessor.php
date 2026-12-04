<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Food\RecipeWeigher;
use App\Message\AnnotateRecipe;
use App\Message\TranslateRecipe;
use App\Security\CurrentHousehold;
use App\Shopping\IngredientCatalog;
use App\Taste\NotesQueue;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Saves a recipe typed or edited by hand, then has it translated into the other language when
 * its text changed (see Recipe::keepOriginalIfUntouched() for edits made to the translation),
 * and its facts read again, and judged against the household's notes, when its title or
 * ingredients did. Ingredients new to the shared food catalog are added and described, and the
 * lines weighed (a weight typed in is kept).
 *
 * @implements ProcessorInterface<Recipe, mixed>
 */
final readonly class RecipeProcessor implements ProcessorInterface
{
    public function __construct(
        private IngredientCatalog $ingredientCatalog,
        private HouseholdOwnedProcessor $persist,
        private MessageBusInterface $bus,
        private NotesQueue $notes,
        private RecipeWeigher $weigher,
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
        if ($data->needsTranslation()) {
            $this->bus->dispatch(new TranslateRecipe($data->getId()->toRfc4122()));
        }
        if ($data->needsFacts()) {
            $this->bus->dispatch(new AnnotateRecipe($data->getId()->toRfc4122()));
        }
        $this->notes->recipeChanged($data);
        $this->ingredientCatalog->recipeChanged($data);
        $this->weigher->weigh($data);
        $this->entityManager->flush();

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
