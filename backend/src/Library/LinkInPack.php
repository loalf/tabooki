<?php

declare(strict_types=1);

namespace App\Library;

use App\Entity\Pack;
use App\Entity\Recipe;

/** The link is the source of a recipe that came with one of the household's packs: nothing to extract. */
final class LinkInPack extends \RuntimeException
{
    public function __construct(public readonly Recipe $recipe, public readonly Pack $pack)
    {
        parent::__construct('This link is already in your library, from a pack.');
    }
}
