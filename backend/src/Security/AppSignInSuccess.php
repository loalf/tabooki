<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\AppSession;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Security\Core\Authentication\Token\TokenInterface;
use Symfony\Component\Security\Http\Authentication\AuthenticationSuccessHandlerInterface;

/**
 * The phone app signed in (password or Google, the app_sign_in firewall): answers with a new app
 * token instead of starting a session. The body may name the phone: {"device": "iPhone 17"}.
 */
final readonly class AppSignInSuccess implements AuthenticationSuccessHandlerInterface
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    public function onAuthenticationSuccess(Request $request, TokenInterface $token): JsonResponse
    {
        $user = $token->getUser();
        \assert($user instanceof User);
        $device = $request->getPayload()->get('device');

        [$session, $secret] = AppSession::issue($user, \is_string($device) ? $device : '');
        $this->entityManager->persist($session);
        $this->entityManager->flush();

        return new JsonResponse(['token' => $secret], JsonResponse::HTTP_CREATED);
    }
}
