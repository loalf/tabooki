<?php

declare(strict_types=1);

namespace App\ApiResource;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Dto\ChangePasswordInput;
use App\Dto\HouseholdMember;
use App\Entity\User;
use App\State\MeProcessor;
use App\State\MeProvider;
use App\State\PasswordProcessor;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

/** The signed-in user and their household: what the SPA needs to boot. */
#[ApiResource(
    shortName: 'Me',
    operations: [
        new Get(uriTemplate: '/me', uriVariables: []),
        // read: true, so the current values are loaded before the merge-patch is applied
        // (API Platform skips reading on PATCH when the URI has no variables).
        new Patch(uriTemplate: '/me', uriVariables: [], read: true, processor: MeProcessor::class),
        new Post(
            uriTemplate: '/me/password',
            uriVariables: [],
            status: 204,
            description: 'Change the password, or add one (no current password then) for someone who only signed in with Google. Other devices are signed out; this one stays signed in.',
            denormalizationContext: ['groups' => ['me:password']],
            input: ChangePasswordInput::class,
            output: false,
            read: false,
            processor: PasswordProcessor::class,
            name: 'me_change_password',
        ),
    ],
    normalizationContext: ['groups' => ['me:read']],
    denormalizationContext: ['groups' => ['me:write']],
    security: "is_granted('ROLE_USER')",
    provider: MeProvider::class,
)]
final class Me
{
    #[ApiProperty(identifier: true)]
    #[Groups(['me:read'])]
    public string $id = '';

    #[Groups(['me:read'])]
    public string $email = '';

    #[Groups(['me:read', 'me:write'])]
    #[Assert\NotBlank]
    #[Assert\Length(max: 100)]
    public string $displayName = '';

    #[Groups(['me:read', 'me:write'])]
    #[Assert\Choice(choices: User::LOCALES)]
    public string $locale = 'es';

    /** False for someone who has only signed in with Google: they can add a password without a current one. */
    #[Groups(['me:read'])]
    public bool $hasPassword = true;

    /** Their Google account is linked: "Continue with Google" signs them in. */
    #[Groups(['me:read'])]
    public bool $google = false;

    #[Groups(['me:read'])]
    public string $householdName = '';

    /**
     * Show the recipe packs to start with (once, right after the first sign-in, while the library
     * is empty). Send false to skip them. No default, so the generated clients don't have to send
     * it with every change to the rest (openapi-typescript makes fields with a default required).
     */
    #[Groups(['me:read', 'me:write'])]
    public ?bool $offerPacks = null;

    #[Groups(['me:read'])]
    public int $defaultServings = 4;

    /**
     * Everyone in the household, oldest first (this user among them).
     *
     * @var list<HouseholdMember>
     */
    #[Groups(['me:read'])]
    public array $members = [];

    /**
     * The models extraction uses now: a recipe extracted with another one (Amazon Nova, an older
     * Claude) can be extracted again with them.
     *
     * @var list<string>
     */
    #[Groups(['me:read'])]
    public array $extractionModels = [];

    /**
     * @param list<string> $extractionModels
     * @param list<User>   $members
     */
    public static function fromUser(User $user, array $extractionModels = [], array $members = [], bool $offerPacks = false): self
    {
        $me = new self();
        $me->id = $user->getId()->toRfc4122();
        $me->email = $user->getEmail();
        $me->displayName = $user->getDisplayName();
        $me->locale = $user->getLocale();
        $me->hasPassword = $user->hasPassword();
        $me->google = null !== $user->getGoogleId();
        $me->householdName = $user->getHousehold()->getName();
        $me->defaultServings = $user->getHousehold()->getDefaultServings();
        $me->extractionModels = $extractionModels;
        $me->offerPacks = $offerPacks;
        $me->members = array_map(static fn (User $member): HouseholdMember => new HouseholdMember($member->getId()->toRfc4122(), $member->getDisplayName()), $members);

        return $me;
    }
}
