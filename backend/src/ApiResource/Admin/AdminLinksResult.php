<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

/** What came of the links pasted into a pack. */
final class AdminLinksResult
{
    /** @var list<AdminPackRecipe> being extracted */
    public array $added = [];

    /** @var list<string> the pack has them already */
    public array $already = [];

    /** @var list<string> not web links */
    public array $invalid = [];
}
