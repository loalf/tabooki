<?php

declare(strict_types=1);

namespace App\Dto;

/** A new app token ("tba_…"), as POST /api/app/login answers. */
final class AppToken
{
    public function __construct(public string $token)
    {
    }
}
