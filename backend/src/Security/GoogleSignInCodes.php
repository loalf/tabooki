<?php

declare(strict_types=1);

namespace App\Security;

use App\Entity\User;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * "Continuar con Google" in the app on the web. Back from Google, the browser lands on the app's
 * /sign-in?google=CODE (SecurityController::googleCallback), and the app trades the code for its
 * token at POST /api/app/google {"code": "…"} (AppGoogleAuthenticator). A code works once, for two
 * minutes, so the year-long token itself never travels in a URL.
 */
final readonly class GoogleSignInCodes
{
    private const int LIFETIME = 120;

    public function __construct(
        #[Autowire(service: 'cache.app')]
        private CacheItemPoolInterface $cache,
    ) {
    }

    public function issue(User $user): string
    {
        $code = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $item = $this->cache->getItem(self::key($code));
        $item->set($user->getUserIdentifier())->expiresAfter(self::LIFETIME);
        $this->cache->save($item);

        return $code;
    }

    /** @return string|null who signed in (their user identifier), or null for an unknown, used or expired code */
    public function redeem(string $code): ?string
    {
        $key = self::key($code);
        $item = $this->cache->getItem($key);
        if (!$item->isHit()) {
            return null;
        }
        $this->cache->deleteItem($key);
        $identifier = $item->get();

        return \is_string($identifier) ? $identifier : null;
    }

    /** Only a hash of the code is kept. */
    private static function key(string $code): string
    {
        return 'google_sign_in_code.'.hash('sha256', $code);
    }
}
