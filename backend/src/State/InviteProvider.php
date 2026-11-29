<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\InvitePreview;
use App\Entity\User;
use App\Household\Invites;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * GET /api/invites/{code}, signed in or not. Every look-up counts against the IP's limit, so
 * codes can't be guessed by trying them.
 *
 * @implements ProviderInterface<InvitePreview>
 */
final readonly class InviteProvider implements ProviderInterface
{
    public function __construct(
        private Invites $invites,
        private Security $security,
        private RequestStack $requests,
        private RateLimiterFactoryInterface $inviteLookupLimiter,
    ) {
    }

    public function provide(Operation $operation, array $uriVariables = [], array $context = []): InvitePreview
    {
        $ip = $this->requests->getMainRequest()?->getClientIp() ?? 'unknown';
        $limit = $this->inviteLookupLimiter->create('ip:'.$ip)->consume();
        if (!$limit->isAccepted()) {
            throw new TooManyRequestsHttpException($limit->getRetryAfter()->getTimestamp() - time(), 'Too many attempts. Try again later.');
        }
        $invite = $this->invites->find(self::code($uriVariables))
            ?? throw new NotFoundHttpException('This invite does not work any more.');

        $household = $invite->getHousehold();
        $preview = new InvitePreview();
        $preview->code = $invite->getDisplayCode();
        $preview->householdName = $household->getName();
        $preview->invitedBy = $invite->getCreatedBy()->getDisplayName();
        $preview->members = array_map(static fn (User $member): string => $member->getDisplayName(), $this->invites->members($household));
        $preview->recipeCount = $this->invites->recipeCount($household);
        $user = $this->security->getUser();
        if ($user instanceof User) {
            $preview->alreadyMember = $user->getHousehold()->getId()->equals($household->getId());
            $preview->recipesThatMove = $this->invites->recipesThatMove($user, $household);
        }

        return $preview;
    }

    /** @param array<string, mixed> $uriVariables */
    private static function code(array $uriVariables): string
    {
        $value = $uriVariables['code'] ?? '';

        return \is_string($value) ? $value : '';
    }
}
