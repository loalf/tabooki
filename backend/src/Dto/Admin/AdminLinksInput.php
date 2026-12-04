<?php

declare(strict_types=1);

namespace App\Dto\Admin;

use Symfony\Component\Validator\Constraints as Assert;

/** Links to add to a pack, as pasted (one per line, or a list). */
final class AdminLinksInput
{
    /** @var list<string> */
    #[Assert\Count(min: 1, max: 50)]
    #[Assert\All([new Assert\Length(max: 2048)])]
    public array $urls = [];
}
