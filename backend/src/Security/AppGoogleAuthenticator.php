<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\User;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Exception\JsonException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Security\Core\Authentication\Token\TokenInterface;
use Symfony\Component\Security\Core\Exception\AuthenticationException;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAuthenticationException;
use Symfony\Component\Security\Core\Exception\TooManyLoginAttemptsAuthenticationException;
use Symfony\Component\Security\Http\Authenticator\AbstractAuthenticator;
use Symfony\Component\Security\Http\Authenticator\Passport\Badge\UserBadge;
use Symfony\Component\Security\Http\Authenticator\Passport\Passport;
use Symfony\Component\Security\Http\Authenticator\Passport\SelfValidatingPassport;

/**
 * "Continue with Google" in the phone app. The app signs in with Google's native SDK (configured
 * with GOOGLE_CLIENT_ID as its web/server client id) and posts the ID token it got:
 * POST /api/app/google {"idToken": "…", "device": "iPhone 17", "locale": "es"}.
 * On the web the app goes through Google's pages instead and posts the one-time code it came back
 * with: {"code": "…", "device": "web"} (GoogleSignInCodes).
 * Answers with an app token, like the password sign-in (AppSignInSuccess).
 */
final class AppGoogleAuthenticator extends AbstractAuthenticator
{
    public function __construct(
        private readonly GoogleIdTokens $idTokens,
        private readonly GoogleAccounts $accounts,
        private readonly GoogleSignInCodes $codes,
        private readonly AppSignInSuccess $success,
        private readonly LoggerInterface $logger,
        #[Autowire('%env(GOOGLE_CLIENT_ID)%')]
        private readonly string $clientId,
    ) {
    }

    public function supports(Request $request): bool
    {
        return '/api/app/google' === $request->getPathInfo() && $request->isMethod('POST') && '' !== $this->clientId;
    }

    public function authenticate(Request $request): Passport
    {
        try {
            $payload = $request->getPayload();
        } catch (JsonException) {
            throw new CustomUserMessageAuthenticationException('Send a JSON body with "idToken".');
        }
        $code = $payload->get('code');
        if (\is_string($code) && '' !== $code) {
            $identifier = $this->codes->redeem($code)
                ?? throw new CustomUserMessageAuthenticationException('The Google sign-in code is unknown, used or expired.');

            return new SelfValidatingPassport(new UserBadge($identifier));
        }
        $idToken = $payload->get('idToken');
        $locale = $payload->get('locale');
        if (!\is_string($idToken) || '' === $idToken) {
            throw new CustomUserMessageAuthenticationException('Send a JSON body with "idToken" or "code".');
        }

        $identity = $this->idTokens->verify($idToken, \in_array($locale, User::LOCALES, true) ? $locale : null);
        $fallbackLocale = $request->getPreferredLanguage(User::LOCALES) ?? User::LOCALES[0];
        $user = $this->accounts->userFor($identity, $fallbackLocale, $request->getClientIp() ?? 'unknown');

        return new SelfValidatingPassport(new UserBadge($user->getUserIdentifier(), static fn () => $user));
    }

    public function onAuthenticationSuccess(Request $request, TokenInterface $token, string $firewallName): Response
    {
        return $this->success->onAuthenticationSuccess($request, $token);
    }

    public function onAuthenticationFailure(Request $request, AuthenticationException $exception): Response
    {
        if ($exception instanceof TooManyLoginAttemptsAuthenticationException) {
            return new JsonResponse(['error' => 'google-limit'], Response::HTTP_TOO_MANY_REQUESTS);
        }
        $this->logger->warning('App Google sign-in failed: {reason}', ['reason' => $exception->getMessageKey()]);

        return new JsonResponse(['error' => 'google'], Response::HTTP_UNAUTHORIZED);
    }
}
