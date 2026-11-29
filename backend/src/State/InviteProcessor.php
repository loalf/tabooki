<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use ApiPlatform\Validator\Exception\ValidationException;
use App\Dto\AppToken;
use App\Dto\InviteSignUpInput;
use App\Entity\AppSession;
use App\Household\Invites;
use App\Repository\UserRepository;
use App\Security\CurrentHousehold;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Validator\ConstraintViolation;
use Symfony\Component\Validator\ConstraintViolationList;

/**
 * POST /api/invites/{code}/accept (signed in) and /api/invites/{code}/sign-up (a new account).
 *
 * @implements ProcessorInterface<InviteSignUpInput|null, AppToken|null>
 */
final readonly class InviteProcessor implements ProcessorInterface
{
    public function __construct(
        private Invites $invites,
        private CurrentHousehold $current,
        private UserRepository $users,
        private EntityManagerInterface $entityManager,
        private RequestStack $requests,
        private RateLimiterFactoryInterface $inviteLookupLimiter,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): ?AppToken
    {
        $ip = $this->requests->getMainRequest()?->getClientIp() ?? 'unknown';
        $limit = $this->inviteLookupLimiter->create('ip:'.$ip)->consume();
        if (!$limit->isAccepted()) {
            throw new TooManyRequestsHttpException($limit->getRetryAfter()->getTimestamp() - time(), 'Too many attempts. Try again later.');
        }
        $invite = $this->invites->find(self::code($uriVariables))
            ?? throw new NotFoundHttpException('This invite does not work any more.');

        if (!$data instanceof InviteSignUpInput) {
            $this->invites->accept($invite, $this->current->user());

            return null;
        }

        if (null !== $this->users->findOneByEmail($data->email)) {
            $message = 'There is already an account with this email: sign in, then open the link again.';
            // The code lets the app tell it apart from a mistyped address.
            throw new ValidationException(new ConstraintViolationList([new ConstraintViolation($message, $message, [], $data, 'email', $data->email, null, 'email-taken')]));
        }
        $user = $this->invites->signUp($invite, $data->displayName, $data->email, $data->password, $data->locale);
        [$session, $token] = AppSession::issue($user, $data->device);
        $this->entityManager->persist($session);
        $this->entityManager->flush();

        return new AppToken($token);
    }

    /** @param array<string, mixed> $uriVariables */
    private static function code(array $uriVariables): string
    {
        $value = $uriVariables['code'] ?? '';

        return \is_string($value) ? $value : '';
    }
}
