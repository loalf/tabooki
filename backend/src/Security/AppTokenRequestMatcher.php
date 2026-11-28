<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\AppSession;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestMatcherInterface;

/**
 * Picks the app firewall (security.yaml) for API requests that carry an app token, so the phone
 * app reaches every endpoint the SPA does, without a session.
 */
final readonly class AppTokenRequestMatcher implements RequestMatcherInterface
{
    public function matches(Request $request): bool
    {
        return str_starts_with($request->getPathInfo(), '/api/')
            && str_starts_with((string) $request->headers->get('Authorization'), 'Bearer '.AppSession::PREFIX);
    }
}
