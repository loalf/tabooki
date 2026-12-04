<?php

declare(strict_types=1);

namespace App\Library;

use App\Entity\Recipe;
use App\Food\RecipeWeigher;
use App\Message\AnnotateRecipe;
use App\Message\TranslateRecipe;
use App\Shopping\IngredientCatalog;
use App\Taste\NotesQueue;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * After a recipe was typed or edited by hand (by its household, or by an admin in a pack): it is
 * translated into the other language when its text changed, its facts read again (and judged
 * against the household's notes) when its title or ingredients did, ingredients new to the
 * shared food catalog are added and described, and the lines weighed (a weight typed in is kept).
 */
final readonly class RecipeChanges
{
    public function __construct(
        private IngredientCatalog $ingredientCatalog,
        private MessageBusInterface $bus,
        private NotesQueue $notes,
        private RecipeWeigher $weigher,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** The recipe is saved (flushed); queue and update what follows from it. */
    public function saved(Recipe $recipe): void
    {
        if ($recipe->needsTranslation()) {
            $this->bus->dispatch(new TranslateRecipe($recipe->getId()->toRfc4122()));
        }
        if ($recipe->needsFacts()) {
            $this->bus->dispatch(new AnnotateRecipe($recipe->getId()->toRfc4122()));
        }
        $this->notes->recipeChanged($recipe);
        $this->ingredientCatalog->recipeChanged($recipe);
        $this->weigher->weigh($recipe);
        $this->entityManager->flush();
    }
}
