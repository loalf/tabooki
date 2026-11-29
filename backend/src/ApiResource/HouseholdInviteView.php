<?php

declare(strict_types=1);

namespace App\ApiResource;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\Dto\HouseholdInviteInput;
use App\Entity\HouseholdInvite;
use App\State\HouseholdInviteProcessor;
use App\State\HouseholdInviteProvider;

/** Invites to the signed-in user's household ("v3 · Invitar (sheet)"). See App\Household\Invites. */
#[ApiResource(
    shortName: 'HouseholdInvite',
    operations: [
        new GetCollection(
            uriTemplate: '/household/invites',
            description: 'Invites not used and not expired yet, newest first.',
            paginationEnabled: false,
            provider: HouseholdInviteProvider::class,
        ),
        new Post(
            uriTemplate: '/household/invites',
            description: 'Without an email: the link to share (the newest one not shared yet, or a new one). With one: a new invite, emailed there.',
            input: HouseholdInviteInput::class,
            processor: HouseholdInviteProcessor::class,
        ),
        new Post(
            uriTemplate: '/household/invites/{id}/shared',
            status: 204,
            description: 'The link was copied or shared: it shows as pending, and the next one is new.',
            input: false,
            output: false,
            read: false,
            processor: HouseholdInviteProcessor::class,
            name: 'household_invite_shared',
        ),
        new Delete(
            uriTemplate: '/household/invites/{id}',
            description: 'Cancel it: the link stops working.',
            read: false,
            processor: HouseholdInviteProcessor::class,
        ),
    ],
    security: "is_granted('ROLE_USER')",
)]
final class HouseholdInviteView
{
    #[ApiProperty(identifier: true)]
    public string $id = '';

    /** "K7P-2QX". */
    public string $code = '';

    /** https://tabooki.xyz/unirse/K7P-2QX */
    public string $url = '';

    /** Who it was emailed to, if it was. */
    public ?string $email = null;

    public bool $shared = false;

    public \DateTimeImmutable $createdAt;

    public \DateTimeImmutable $expiresAt;

    public static function from(HouseholdInvite $invite, string $url): self
    {
        $view = new self();
        $view->id = $invite->getId()->toRfc4122();
        $view->code = $invite->getDisplayCode();
        $view->url = $url;
        $view->email = $invite->getEmail();
        $view->shared = null !== $invite->getSharedAt() || null !== $invite->getEmail();
        $view->createdAt = $invite->getCreatedAt();
        $view->expiresAt = $invite->getExpiresAt();

        return $view;
    }
}
