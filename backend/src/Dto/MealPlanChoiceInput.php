<?php

declare(strict_types=1);

namespace App\Dto;

use Symfony\Component\Validator\Constraints as Assert;

/** A recipe for a day and meal ("jueves cena: lasaña"), in any week, planned or not. */
final class MealPlanChoiceInput
{
    #[Assert\NotBlank]
    #[Assert\Date]
    public string $date = '';

    #[Assert\Choice(choices: ['lunch', 'dinner'])]
    public string $slot = 'dinner';

    /** Id of a library recipe. */
    #[Assert\NotBlank]
    #[Assert\Uuid]
    public string $recipe = '';
}
