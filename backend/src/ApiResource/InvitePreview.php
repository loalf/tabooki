<?php

declare(strict_types=1);

namespace App\ApiResource;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\Post;
use App\Dto\AppToken;
use App\Dto\InviteSignUpInput;
use App\State\InviteProcessor;
use App\State\InviteProvider;

/**
 * An invite link opened by the person invited ("v3 · Unirse a una casa"), signed in or not.
 * A code that is wrong, used or expired answers 404 ("ya no sirve").
 */
#[ApiResource(
    shortName: 'Invite',
    operations: [
        new Get(
            uriTemplate: '/invites/{code}',
            description: 'Who invites, to which household, and what joining brings along.',
            provider: InviteProvider::class,
        ),
        new Post(
            uriTemplate: '/invites/{code}/accept',
            status: 204,
            description: 'Join the household. Your recipes come along if you were alone in yours, which then goes away (menus, lists and taste with it).',
            input: false,
            output: false,
            read: false,
            security: "is_granted('ROLE_USER')",
            processor: InviteProcessor::class,
            name: 'invite_accept',
        ),
        new Post(
            uriTemplate: '/invites/{code}/sign-up',
            status: 201,
            description: 'Create an account in the household and sign this phone in: answers an app token, as /api/app/login does.',
            input: InviteSignUpInput::class,
            output: AppToken::class,
            read: false,
            processor: InviteProcessor::class,
            name: 'invite_sign_up',
        ),
    ],
)]
final class InvitePreview
{
    /** "K7P-2QX". */
    #[ApiProperty(identifier: true)]
    public string $code = '';

    public string $householdName = '';

    public string $invitedBy = '';

    /**
     * Who's in already, oldest first.
     *
     * @var list<string>
     */
    public array $members = [];

    public int $recipeCount = 0;

    /** Signed in: how many of your recipes would come along (0 when you share your household with others). */
    public ?int $recipesThatMove = null;

    /** Signed in and already in this household. */
    public bool $alreadyMember = false;
}
