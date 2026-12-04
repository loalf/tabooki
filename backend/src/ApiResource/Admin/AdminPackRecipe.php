<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use App\Entity\PackRecipe;

/** A link in a pack and the recipe that came out of it, for the back office. */
final class AdminPackRecipe
{
    public string $id = '';

    /** Null while it is being extracted, or when nothing came out of the link. */
    public ?string $recipeId = null;

    public string $title = '';

    public ?string $thumbnail = null;

    public string $url = '';

    public string $platform = 'web';

    public ?string $author = null;

    public ?int $totalMinutes = null;

    public ?int $kcal = null;

    /** extracting, failed, review, ready, published, corrected, retiring or retired (PackRecipe::state()). */
    public string $state = 'extracting';

    public int $position = 0;

    /** Why extraction failed, or what it needs. */
    public ?string $message = null;

    public static function of(PackRecipe $packRecipe): self
    {
        $recipe = $packRecipe->recipe();
        $source = $packRecipe->getSource();
        $view = new self();
        $view->id = $packRecipe->getId()->toRfc4122();
        $view->recipeId = $recipe?->getId()->toRfc4122();
        $view->title = $recipe?->getTitle() ?? $source->getTitle() ?? $source->getUrl();
        $view->thumbnail = $source->getThumbnail();
        $view->url = $source->getUrl();
        $view->platform = $source->getPlatform()->value;
        $view->author = $source->getAuthor();
        $view->totalMinutes = $recipe?->getTotalMinutes();
        $kcal = $recipe?->getNutrition()['kcal'] ?? null;
        $view->kcal = null === $kcal ? null : (int) $kcal;
        $view->state = $packRecipe->state();
        $view->position = $packRecipe->getPosition();
        $view->message = $source->getStatusMessage();

        return $view;
    }
}
