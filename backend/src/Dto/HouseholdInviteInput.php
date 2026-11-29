<?php

declare(strict_types=1);

namespace App\Dto;

use Symfony\Component\Validator\Constraints as Assert;

final class HouseholdInviteInput
{
    /** Email the invite there; without it, the answer is the link to share. */
    #[Assert\Email]
    #[Assert\Length(max: 180)]
    public ?string $email = null;
}
