<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\AppSession;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Security\Core\Exception\BadCredentialsException;
use Symfony\Component\Security\Http\AccessToken\AccessTokenHandlerInterface;
use Symfony\Component\Security\Http\Authenticator\Passport\Badge\UserBadge;

/** "Authorization: Bearer tba_…" from the phone app: the app firewall in security.yaml. */
final readonly class AppTokenHandler implements AccessTokenHandlerInterface
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    public function getUserBadgeFrom(#[\SensitiveParameter] string $accessToken): UserBadge
    {
        $session = $this->find($accessToken);
        if (null === $session || $session->isExpired()) {
            throw new BadCredentialsException('Invalid or expired app token.');
        }

        if ($session->touch()) {
            $this->entityManager->flush();
        }
        $user = $session->getUser();

        return new UserBadge($user->getUserIdentifier(), static fn () => $user);
    }

    public function find(#[\SensitiveParameter] string $token): ?AppSession
    {
        return str_starts_with($token, AppSession::PREFIX)
            ? $this->entityManager->getRepository(AppSession::class)->findOneBy(['tokenHash' => AppSession::hash($token)])
            : null;
    }
}
