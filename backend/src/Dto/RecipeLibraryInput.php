<?php

declare(strict_types=1);

namespace App\Dto;

use Symfony\Component\Serializer\Attribute\Groups;

/** Hide a pack recipe from the library, or bring it back. */
final class RecipeLibraryInput
{
    #[Groups(['recipe:pack'])]
    public bool $hidden = true;
}
