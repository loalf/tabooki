<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\ApiResource\HouseholdInviteView;
use App\Dto\HouseholdInviteInput;
use App\Household\Invites;
use App\Security\CurrentHousehold;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * POST /api/household/invites (the link to share, or a new one emailed), POST …/{id}/shared and
 * DELETE …/{id}. Emailed invites are limited per user, so the app can't be used to send mail.
 *
 * @implements ProcessorInterface<HouseholdInviteInput|null, HouseholdInviteView|null>
 */
final readonly class HouseholdInviteProcessor implements ProcessorInterface
{
    public function __construct(
        private Invites $invites,
        private CurrentHousehold $current,
        private RateLimiterFactoryInterface $inviteEmailLimiter,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): ?HouseholdInviteView
    {
        $user = $this->current->user();

        if ($data instanceof HouseholdInviteInput) {
            if (null === $data->email || '' === trim($data->email)) {
                $invite = $this->invites->current($user);
            } else {
                if (!$this->inviteEmailLimiter->create('user:'.$user->getId()->toRfc4122())->consume()->isAccepted()) {
                    throw new TooManyRequestsHttpException(3600, 'Too many invites by email today. Share the link instead.');
                }
                $invite = $this->invites->email($user, $data->email);
            }

            return HouseholdInviteView::from($invite, $this->invites->url($invite));
        }

        $invite = $this->invites->findPending($user->getHousehold(), self::id($uriVariables))
            ?? throw new NotFoundHttpException('No such invite.');
        if ($operation instanceof Delete) {
            $this->invites->cancel($invite);
        } else {
            $this->invites->markShared($invite);
        }

        return null;
    }

    /** @param array<string, mixed> $uriVariables */
    private static function id(array $uriVariables): string
    {
        $value = $uriVariables['id'] ?? '';

        return \is_string($value) ? $value : '';
    }
}
