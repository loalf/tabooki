<?php

declare(strict_types=1);

namespace App\Security;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAuthenticationException;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface as HttpException;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Reads Google ID tokens: who signed in, once the claims check out.
 *
 * The web's sign-in (GoogleSignIn) gets its token straight from Google's token endpoint, so only
 * the claims need checking. The phone app's native Google sign-in hands its token to the app,
 * which posts it to us: verify() also checks Google's RS256 signature against Google's
 * published certificates (cached for as long as Google says).
 */
final readonly class GoogleIdTokens
{
    public const string CERTS_URL = 'https://www.googleapis.com/oauth2/v1/certs';
    private const array ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
    private const string CACHE_KEY = 'google_id_token_certs';

    public function __construct(
        #[Autowire(service: 'google.http_client')]
        private HttpClientInterface $http,
        #[Autowire(service: 'cache.app')]
        private CacheItemPoolInterface $cache,
        #[Autowire('%env(GOOGLE_CLIENT_ID)%')]
        private string $clientId,
    ) {
    }

    /**
     * A token the phone app sent: signature and claims.
     *
     * @throws CustomUserMessageAuthenticationException
     */
    public function verify(#[\SensitiveParameter] string $jwt, ?string $locale): GoogleIdentity
    {
        $parts = explode('.', $jwt);
        $header = 3 === \count($parts) ? self::json($parts[0]) : [];
        $kid = $header['kid'] ?? null;
        $signature = 3 === \count($parts) ? self::base64UrlDecode($parts[2]) : false;
        if ('RS256' !== ($header['alg'] ?? null) || !\is_string($kid) || false === $signature) {
            throw new CustomUserMessageAuthenticationException('That is not a Google ID token.');
        }

        $certificate = $this->certificates()[$kid] ?? $this->certificates(refresh: true)[$kid] ?? null;
        if (null === $certificate || 1 !== openssl_verify($parts[0].'.'.$parts[1], $signature, $certificate, \OPENSSL_ALGO_SHA256)) {
            throw new CustomUserMessageAuthenticationException('The Google ID token is not signed by Google.');
        }

        return $this->identity(self::json($parts[1]), nonce: null, target: '/', locale: $locale);
    }

    /**
     * Checks the claims of an ID token whose origin is already trusted, or was just verified.
     *
     * @param array<string, mixed> $claims
     * @param string|null          $nonce  the one the sign-in sent, when it sent one
     *
     * @throws CustomUserMessageAuthenticationException
     */
    public function identity(array $claims, ?string $nonce, string $target, ?string $locale): GoogleIdentity
    {
        $valid = \in_array($claims['iss'] ?? null, self::ISSUERS, true)
            && '' !== $this->clientId && ($claims['aud'] ?? null) === $this->clientId
            && \is_int($claims['exp'] ?? null) && $claims['exp'] > time() - 60
            && (null === $nonce || (\is_string($claims['nonce'] ?? null) && hash_equals($nonce, $claims['nonce'])))
            && \is_string($claims['sub'] ?? null) && '' !== $claims['sub']
            && \is_string($claims['email'] ?? null) && '' !== $claims['email'];
        if (!$valid) {
            throw new CustomUserMessageAuthenticationException('Google sent an ID token that is not for this sign-in.');
        }
        if (true !== ($claims['email_verified'] ?? false)) {
            throw new CustomUserMessageAuthenticationException('The Google account has no verified email address.');
        }

        return new GoogleIdentity(
            id: $claims['sub'],
            email: mb_strtolower($claims['email']),
            name: \is_string($claims['name'] ?? null) ? trim($claims['name']) : '',
            givenName: \is_string($claims['given_name'] ?? null) ? trim($claims['given_name']) : '',
            target: $target,
            locale: $locale,
        );
    }

    /**
     * The claims of a JWT, unverified.
     *
     * @return array<string, mixed>
     */
    public static function claims(string $jwt): array
    {
        $parts = explode('.', $jwt);

        return 3 === \count($parts) ? self::json($parts[1]) : [];
    }

    /**
     * Google's signing certificates by key id. Refreshed when a token names a key we don't have
     * yet: Google rotates them every few days.
     *
     * @return array<string, string> PEM certificates
     */
    private function certificates(bool $refresh = false): array
    {
        $item = $this->cache->getItem(self::CACHE_KEY);
        if ($item->isHit() && !$refresh) {
            /** @var array<string, string> $cached */
            $cached = $item->get();

            return $cached;
        }

        try {
            $response = $this->http->request('GET', self::CERTS_URL);
            $answer = 200 === $response->getStatusCode() ? $response->toArray() : [];
            $maxAge = preg_match('/max-age=(\d+)/', $response->getHeaders(false)['cache-control'][0] ?? '', $match) ? (int) $match[1] : 3600;
        } catch (HttpException) {
            return [];
        }
        $certificates = [];
        foreach ($answer as $kid => $pem) {
            if (\is_string($kid) && \is_string($pem)) {
                $certificates[$kid] = $pem;
            }
        }
        if ([] !== $certificates) {
            $this->cache->save($item->set($certificates)->expiresAfter($maxAge));
        }

        return $certificates;
    }

    /** @return array<string, mixed> */
    private static function json(string $part): array
    {
        $json = self::base64UrlDecode($part);
        /** @var array<string, mixed>|null $data a JSON object */
        $data = false === $json ? null : json_decode($json, true);

        return \is_array($data) ? $data : [];
    }

    private static function base64UrlDecode(string $part): string|false
    {
        return base64_decode(strtr($part, '-_', '+/'), true);
    }
}
