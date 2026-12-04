<?php

declare(strict_types=1);

namespace App\EventListener;

use App\Entity\Recipe;
use App\Security\CurrentHousehold;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsEntityListener;
use Doctrine\ORM\Events;

/**
 * In a request, every recipe loaded shows the signed-in household's favourite, rating and notes
 * judgement (its LibraryEntry), wherever it appears: the library, a recipe, the menu. Code that
 * runs outside a request says whose they are itself (Recipe::viewAs()).
 */
#[AsEntityListener(event: Events::postLoad, entity: Recipe::class)]
final readonly class RecipeViewerListener
{
    public function __construct(private CurrentHousehold $current)
    {
    }

    public function postLoad(Recipe $recipe): void
    {
        $household = $this->current->householdOrNull();
        if (null !== $household) {
            $recipe->viewAs($household);
        }
    }
}
