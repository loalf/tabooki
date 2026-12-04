<?php

declare(strict_types=1);

namespace App\Dto\Admin;

use Symfony\Component\Validator\Constraints as Assert;

/** A pack's details, when created or changed (fields left out stay as they are). */
final class AdminPackInput
{
    #[Assert\NotBlank(allowNull: true)]
    #[Assert\Length(max: 100)]
    public ?string $title = null;

    #[Assert\Length(max: 300)]
    public ?string $description = null;

    #[Assert\Choice(choices: ['es', 'en'])]
    public ?string $language = null;
}
