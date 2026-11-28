<?php

declare(strict_types=1);

namespace App\Controller;

use App\Security\AppTokenHandler;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Sign-in for the phone app, which uses tokens instead of the session cookie (App\Entity\AppSession).
 * Signing in happens in the app_sign_in firewall (security.yaml): json_login with
 * App\Security\AppSignInSuccess, and App\Security\AppGoogleAuthenticator. These actions are only
 * reached when it didn't run.
 */
#[AsController]
final readonly class AppAuthController
{
    public function __construct(private AppTokenHandler $tokens, private EntityManagerInterface $entityManager)
    {
    }

    /** {"email", "password", "device"?} → 201 {"token": "tba_…"} */
    #[Route('/api/app/login', name: 'api_app_login', methods: ['POST'])]
    public function login(): JsonResponse
    {
        return new JsonResponse(['error' => 'Send a JSON body with "email" and "password".'], Response::HTTP_BAD_REQUEST);
    }

    /** {"idToken", "device"?, "locale"?} → 201 {"token": "tba_…"} */
    #[Route('/api/app/google', name: 'api_app_google', methods: ['POST'])]
    public function google(): JsonResponse
    {
        return new JsonResponse(['error' => 'Google sign-in is not set up.'], Response::HTTP_NOT_FOUND);
    }

    /** Signs this phone out: its token stops working. */
    #[Route('/api/app/logout', name: 'api_app_logout', methods: ['POST'])]
    public function logout(Request $request): Response
    {
        $header = (string) $request->headers->get('Authorization');
        $session = str_starts_with($header, 'Bearer ') ? $this->tokens->find(substr($header, 7)) : null;
        if (null !== $session) {
            $this->entityManager->remove($session);
            $this->entityManager->flush();
        }

        return new Response(status: Response::HTTP_NO_CONTENT);
    }
}
