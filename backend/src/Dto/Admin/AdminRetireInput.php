<?php

declare(strict_types=1);

namespace App\Dto\Admin;

/** Retire a published recipe with the next publish, or keep it after all. */
final class AdminRetireInput
{
    public bool $retire = true;
}
