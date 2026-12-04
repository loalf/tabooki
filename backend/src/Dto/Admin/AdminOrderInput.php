<?php

declare(strict_types=1);

namespace App\Dto\Admin;

use Symfony\Component\Validator\Constraints as Assert;

/** Packs, or a pack's recipes, in their new order. */
final class AdminOrderInput
{
    /** @var list<string> */
    #[Assert\All([new Assert\Uuid()])]
    public array $ids = [];
}
