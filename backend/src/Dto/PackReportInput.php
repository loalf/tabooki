<?php

declare(strict_types=1);

namespace App\Dto;

use App\Enum\ReportKind;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/** What is wrong with a pack recipe ("Avisar de un error"). */
final class PackReportInput
{
    #[Groups(['recipe:pack'])]
    #[Assert\Choice(callback: [self::class, 'kinds'])]
    public string $kind = 'other';

    #[Groups(['recipe:pack'])]
    #[Assert\Length(max: 2000)]
    public ?string $text = null;

    /** @return list<string> */
    public static function kinds(): array
    {
        return array_map(static fn (ReportKind $k): string => $k->value, ReportKind::cases());
    }
}
