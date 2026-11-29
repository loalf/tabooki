<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\AppSession;
use App\Repository\UserRepository;
use App\Security\GoogleIdTokens;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/** The phone app signs in with tokens (App\Entity\AppSession), never a session cookie. */
final class AppSignInTest extends ApiTestCase
{
    use SignsInUsers;

    private const string CLIENT_ID = 'test-client.apps.googleusercontent.com';

    protected static ?bool $alwaysBootKernel = false;

    private Client $client;

    /** Google's signing key in these tests, and the certificate it publishes for it. */
    private static \OpenSSLAsymmetricKey $googleKey;
    private static string $googleCertificate;

    private int $certificateFetches = 0;

    public static function setUpBeforeClass(): void
    {
        [self::$googleKey, self::$googleCertificate] = self::keyAndCertificate();
    }

    protected function setUp(): void
    {
        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->client->disableReboot();
        self::getContainer()->get('cache.rate_limiter')->clear();
        self::getContainer()->get('cache.app')->clear();
    }

    public function testAPasswordSignInGivesATokenThatOpensTheApi(): void
    {
        $ana = $this->createUser('ana@example.com');

        $token = $this->signInWithPassword('ana@example.com', 'secret-password', device: 'iPhone 17');

        self::assertStringStartsWith('tba_', $token);
        self::assertSame([], $this->client->getResponse()?->getHeaders(false)['set-cookie'] ?? [], 'no session, no cookie');
        $this->asApp($token)->request('GET', '/api/me');
        self::assertResponseIsSuccessful();
        self::assertJsonContains(['id' => $ana->getId()->toRfc4122(), 'email' => 'ana@example.com']);
        self::assertSame([], $this->client->getResponse()?->getHeaders(false)['set-cookie'] ?? []);

        $stored = $this->entityManager()->getConnection()->fetchOne('SELECT token_hash FROM app_session');
        self::assertSame(hash('sha256', $token), $stored, 'only the hash is stored');
    }

    public function testChangingThePasswordOnAPhoneSignsTheOtherPhonesOut(): void
    {
        $this->createUser('ana@example.com');
        $other = $this->signInWithPassword('ana@example.com', 'secret-password', device: 'iPad');
        $this->client->getCookieJar()->clear();
        $mine = $this->signInWithPassword('ana@example.com', 'secret-password', device: 'iPhone');

        $this->asApp($mine)->request('POST', '/api/me/password', ['json' => ['currentPassword' => 'secret-password', 'newPassword' => 'another-password']]);

        self::assertResponseStatusCodeSame(204);
        self::assertSame([], $this->client->getResponse()?->getHeaders(false)['set-cookie'] ?? [], 'still no session cookie');
        $this->asApp($mine)->request('GET', '/api/me');
        self::assertResponseIsSuccessful();
        $this->asApp($other)->request('GET', '/api/me');
        self::assertResponseStatusCodeSame(401);
    }

    public function testResettingThePasswordSignsEveryPhoneOut(): void
    {
        $ana = $this->createUser('ana@example.com');
        $this->signInWithPassword('ana@example.com', 'secret-password');

        self::getContainer()->get(\App\Security\PasswordReset::class)->setPassword($ana, 'another-password');

        self::assertSame(0, $this->countSessions());
    }

    public function testAWrongPasswordGetsNoToken(): void
    {
        $this->createUser('ana@example.com');

        $this->client->request('POST', '/api/app/login', ['json' => ['email' => 'ana@example.com', 'password' => 'wrong']]);

        self::assertResponseStatusCodeSame(401);
        self::assertSame(0, $this->countSessions());
    }

    public function testPasswordGuessingIsThrottled(): void
    {
        $this->createUser('ana@example.com');
        for ($i = 0; $i < 5; ++$i) {
            $this->client->request('POST', '/api/app/login', ['json' => ['email' => 'ana@example.com', 'password' => 'wrong']]);
        }

        $this->client->request('POST', '/api/app/login', ['json' => ['email' => 'ana@example.com', 'password' => 'secret-password']]);

        self::assertResponseStatusCodeSame(401);
        self::assertSame(0, $this->countSessions());
    }

    /** @return iterable<string, array{string}> */
    public static function badTokens(): iterable
    {
        yield 'unknown' => ['tba_not-a-real-token'];
        yield 'not an app token' => ['tbk_not-for-the-app'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('badTokens')]
    public function testAnUnknownTokenOpensNothing(string $token): void
    {
        $this->asApp($token)->request('GET', '/api/me');

        self::assertResponseStatusCodeSame(401);
    }

    public function testSigningOutRevokesTheToken(): void
    {
        $this->createUser('ana@example.com');
        $token = $this->signInWithPassword('ana@example.com', 'secret-password');

        $this->asApp($token)->request('POST', '/api/app/logout');
        self::assertResponseStatusCodeSame(204);

        $this->asApp($token)->request('GET', '/api/me');
        self::assertResponseStatusCodeSame(401);
    }

    public function testATokenUnusedForAYearExpires(): void
    {
        $this->createUser('ana@example.com');
        $token = $this->signInWithPassword('ana@example.com', 'secret-password');
        $session = $this->entityManager()->getRepository(AppSession::class)->findOneBy([]);
        self::assertNotNull($session);
        $session->setLastUsedAt(new \DateTimeImmutable('-366 days'));
        $this->entityManager()->flush();

        $this->asApp($token)->request('GET', '/api/me');

        self::assertResponseStatusCodeSame(401);
    }

    public function testEachUserSeesAndSignsOutOnlyTheirOwnPhones(): void
    {
        $ana = $this->createUser('ana@example.com', 'Casa');
        $this->createUser('luis@example.com', household: $ana->getHousehold());
        $anaPhone = $this->signInWithPassword('ana@example.com', 'secret-password', device: 'iPhone de Ana');
        $anaTablet = $this->signInWithPassword('ana@example.com', 'secret-password', device: 'iPad');
        $luisPhone = $this->signInWithPassword('luis@example.com', 'secret-password', device: 'Pixel de Luis');

        /** @var list<array{id: string, name: string}> $phones */
        $phones = $this->asApp($anaPhone)->request('GET', '/api/app-sessions')->toArray();
        self::assertEqualsCanonicalizing(['iPhone de Ana', 'iPad'], array_column($phones, 'name'));
        self::assertArrayNotHasKey('token', $phones[0]);

        /** @var list<array{id: string, name: string}> $luisPhones */
        $luisPhones = $this->asApp($luisPhone)->request('GET', '/api/app-sessions')->toArray();
        $this->asApp($anaPhone)->request('DELETE', '/api/app-sessions/'.$luisPhones[0]['id']);
        self::assertResponseStatusCodeSame(404, "Ana can't sign Luis out");

        $tablet = array_values(array_filter($phones, static fn (array $p): bool => 'iPad' === $p['name']))[0];
        $this->asApp($anaPhone)->request('DELETE', '/api/app-sessions/'.$tablet['id']);
        self::assertResponseStatusCodeSame(204);
        $this->asApp($anaTablet)->request('GET', '/api/me');
        self::assertResponseStatusCodeSame(401);
        $this->asApp($anaPhone)->request('GET', '/api/me');
        self::assertResponseIsSuccessful();
    }

    public function testTheWebSignInStillUsesTheSession(): void
    {
        $ana = $this->createUser('ana@example.com');

        $this->signIn($this->client, $ana);
        $this->client->request('GET', '/api/me');

        self::assertResponseIsSuccessful();
    }

    public function testGoogleSignInFromTheAppCreatesAnAccount(): void
    {
        $token = $this->signInWithGoogle(['sub' => 'g-1', 'email' => 'Marta@gmail.com', 'given_name' => 'Marta'], locale: 'es');

        $this->asApp($token)->request('GET', '/api/me');
        self::assertJsonContains(['email' => 'marta@gmail.com', 'householdName' => 'Casa de Marta', 'locale' => 'es', 'google' => true]);

        // Again: the same account, and Google's certificates come from the cache.
        $this->signInWithGoogle(['sub' => 'g-1', 'email' => 'marta@gmail.com']);
        self::assertCount(1, $this->users()->findBy(['googleId' => 'g-1']));
        self::assertSame(1, $this->certificateFetches);
    }

    public function testGoogleSignInFromTheAppLinksAnExistingAccount(): void
    {
        $ana = $this->createUser('ana@example.com');

        $token = $this->signInWithGoogle(['sub' => 'g-ana', 'email' => 'ana@example.com']);

        $this->asApp($token)->request('GET', '/api/me');
        self::assertJsonContains(['id' => $ana->getId()->toRfc4122(), 'hasPassword' => true, 'google' => true]);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function badGoogleClaims(): iterable
    {
        yield 'for another app' => [['aud' => 'someone-else.apps.googleusercontent.com']];
        yield 'from another issuer' => [['iss' => 'https://evil.example']];
        yield 'expired' => [['exp' => time() - 3600]];
        yield 'unverified email' => [['email_verified' => false]];
    }

    /** @param array<string, mixed> $override */
    #[\PHPUnit\Framework\Attributes\DataProvider('badGoogleClaims')]
    public function testABadGoogleIdTokenIsRefused(array $override): void
    {
        $this->postGoogle($this->googleIdToken(['sub' => 'g-1', 'email' => 'marta@gmail.com', ...$override]));

        self::assertResponseStatusCodeSame(401);
        self::assertJsonEquals(['error' => 'google']);
        self::assertNull($this->users()->findOneByEmail('marta@gmail.com'));
    }

    public function testAGoogleIdTokenNotSignedByGoogleIsRefused(): void
    {
        [$forger] = self::keyAndCertificate();

        $this->postGoogle($this->googleIdToken(['sub' => 'g-1', 'email' => 'marta@gmail.com'], key: $forger));

        self::assertResponseStatusCodeSame(401);
        self::assertNull($this->users()->findOneByEmail('marta@gmail.com'));
    }

    public function testAGoogleIdTokenWithATamperedEmailIsRefused(): void
    {
        $this->createUser('ana@example.com');
        [$header, , $signature] = explode('.', $this->googleIdToken(['sub' => 'g-1', 'email' => 'marta@gmail.com']));
        $claims = self::part(['iss' => 'https://accounts.google.com', 'aud' => self::CLIENT_ID, 'exp' => time() + 3600, 'email_verified' => true, 'sub' => 'g-1', 'email' => 'ana@example.com']);

        $this->postGoogle("{$header}.{$claims}.{$signature}");

        self::assertResponseStatusCodeSame(401);
        self::assertNull($this->users()->findOneByEmail('ana@example.com')?->getGoogleId());
    }

    public function testAGoogleKeyWeHaveNotSeenRefreshesTheCertificates(): void
    {
        $this->signInWithGoogle(['sub' => 'g-1', 'email' => 'marta@gmail.com']);
        // Google rotated its keys.
        [self::$googleKey, self::$googleCertificate] = self::keyAndCertificate();

        $this->signInWithGoogle(['sub' => 'g-1', 'email' => 'marta@gmail.com'], kid: 'new-key');

        self::assertSame(2, $this->certificateFetches);
    }

    public function testFewNewAccountsADayFromTheAppToo(): void
    {
        for ($i = 1; $i <= 5; ++$i) {
            $this->signInWithGoogle(['sub' => 'g-'.$i, 'email' => "person{$i}@gmail.com"]);
        }

        $this->postGoogle($this->googleIdToken(['sub' => 'g-6', 'email' => 'person6@gmail.com']));

        self::assertResponseStatusCodeSame(429);
        self::assertJsonEquals(['error' => 'google-limit']);
    }

    private function signInWithPassword(string $email, string $password, string $device = 'Phone'): string
    {
        /** @var array{token: string} $answer */
        $answer = $this->client->request('POST', '/api/app/login', ['json' => ['email' => $email, 'password' => $password, 'device' => $device]])->toArray();
        self::assertResponseStatusCodeSame(201);

        return $answer['token'];
    }

    /** @param array<string, mixed> $claims */
    private function signInWithGoogle(array $claims, string $locale = 'en', string $kid = 'k1'): string
    {
        $this->postGoogle($this->googleIdToken($claims, kid: $kid), $locale);
        self::assertResponseStatusCodeSame(201);
        /** @var array{token: string} $answer */
        $answer = $this->client->getResponse()?->toArray() ?? [];

        return $answer['token'];
    }

    private function postGoogle(string $idToken, string $locale = 'en'): void
    {
        $this->mockGoogleCertificates();
        $this->client->request('POST', '/api/app/google', ['json' => ['idToken' => $idToken, 'device' => 'Pixel 9', 'locale' => $locale]]);
    }

    /**
     * A Google ID token as the native SDK gives it to the app, signed with Google's key.
     *
     * @param array<string, mixed> $claims
     */
    private function googleIdToken(array $claims, ?\OpenSSLAsymmetricKey $key = null, string $kid = 'k1'): string
    {
        $claims += ['iss' => 'https://accounts.google.com', 'aud' => self::CLIENT_ID, 'exp' => time() + 3600, 'email_verified' => true];
        $signed = self::part(['alg' => 'RS256', 'kid' => $kid, 'typ' => 'JWT']).'.'.self::part($claims);
        openssl_sign($signed, $signature, $key ?? self::$googleKey, \OPENSSL_ALGO_SHA256);
        self::assertIsString($signature);

        return $signed.'.'.rtrim(strtr(base64_encode($signature), '+/', '-_'), '=');
    }

    /** Google publishes the current key under the kid the next token will use. */
    private function mockGoogleCertificates(): void
    {
        $google = self::getContainer()->get('google.http_client');
        self::assertInstanceOf(MockHttpClient::class, $google);
        $google->setResponseFactory(function (string $method, string $url): MockResponse {
            self::assertSame(['GET', GoogleIdTokens::CERTS_URL], [$method, $url]);
            ++$this->certificateFetches;
            $kid = 1 === $this->certificateFetches ? 'k1' : 'new-key';

            return new JsonMockResponse([$kid => self::$googleCertificate], ['response_headers' => ['cache-control' => 'public, max-age=21600']]);
        });
    }

    private function asApp(string $token): Client
    {
        $this->client->setDefaultOptions(['headers' => ['Accept' => 'application/json', 'Authorization' => 'Bearer '.$token]]);
        $this->client->getCookieJar()->clear();

        return $this->client;
    }

    /** @return array{\OpenSSLAsymmetricKey, string} */
    private static function keyAndCertificate(): array
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => \OPENSSL_KEYTYPE_RSA]);
        self::assertInstanceOf(\OpenSSLAsymmetricKey::class, $key);
        $signer = $key; // openssl_csr_new() takes it by reference
        $csr = openssl_csr_new(['commonName' => 'accounts.google.com'], $signer);
        self::assertInstanceOf(\OpenSSLCertificateSigningRequest::class, $csr);
        $certificate = openssl_csr_sign($csr, null, $key, 1);
        self::assertNotFalse($certificate);
        openssl_x509_export($certificate, $pem);
        self::assertIsString($pem);

        return [$key, $pem];
    }

    /** @param array<string, mixed> $json */
    private static function part(array $json): string
    {
        return rtrim(strtr(base64_encode(json_encode($json, \JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
    }

    private function countSessions(): int
    {
        return $this->entityManager()->getRepository(AppSession::class)->count([]);
    }

    private function entityManager(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }

    private function users(): UserRepository
    {
        $users = self::getContainer()->get(UserRepository::class);
        self::assertInstanceOf(UserRepository::class, $users);

        return $users;
    }
}
