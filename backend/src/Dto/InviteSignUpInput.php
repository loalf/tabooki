<?php

declare(strict_types=1);

namespace App\Dto;

use App\Entity\User;
use App\Security\PasswordReset;
use Symfony\Component\Validator\Constraints as Assert;

/** A new account from an invite link: it starts in the inviting household. */
final class InviteSignUpInput
{
    #[Assert\NotBlank]
    #[Assert\Length(max: 100)]
    public string $displayName = '';

    #[Assert\NotBlank]
    #[Assert\Email]
    #[Assert\Length(max: 180)]
    public string $email = '';

    #[Assert\NotBlank]
    #[Assert\Length(min: PasswordReset::MIN_LENGTH, max: 4096)]
    public string $password = '';

    #[Assert\Choice(choices: User::LOCALES)]
    public string $locale = 'es';

    /** Names the phone in "signed-in devices", as at sign-in. */
    #[Assert\Length(max: 100)]
    public string $device = '';
}
