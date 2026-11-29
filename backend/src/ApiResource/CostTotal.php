<?php

declare(strict_types=1);

namespace App\ApiResource;

final class CostTotal
{
    public float $usd = 0.0;

    public int $calls = 0;

    /** Calls that failed (they still count, and may have cost something). */
    public int $failed = 0;

    public int $inputTokens = 0;

    public int $outputTokens = 0;
}
