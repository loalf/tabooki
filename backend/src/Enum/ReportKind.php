<?php

declare(strict_types=1);

namespace App\Enum;

/** What a household says is wrong with a pack recipe ("Avisar de un error"). */
enum ReportKind: string
{
    case Amount = 'amount';
    case Ingredient = 'ingredient';
    case Step = 'step';
    case Photo = 'photo';
    case Other = 'other';
}
