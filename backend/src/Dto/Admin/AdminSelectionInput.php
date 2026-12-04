<?php

declare(strict_types=1);

namespace App\Dto\Admin;

use Symfony\Component\Validator\Constraints as Assert;

/** Some of a pack's recipes, chosen in the back office. */
final class AdminSelectionInput
{
    /** @var list<string> pack recipe ids */
    #[Assert\Count(min: 1)]
    #[Assert\All([new Assert\Uuid()])]
    public array $ids = [];
}
