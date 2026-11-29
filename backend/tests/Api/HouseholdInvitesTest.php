<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\Household;
use App\Entity\MealPlan;
use App\Entity\Recipe;
use App\Entity\Source;
use App\Entity\User;
use App\Enum\SourcePlatform;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\MailerAssertionsTrait;
use Symfony\Component\Mime\Email;

final class HouseholdInvitesTest extends ApiTestCase
{
    use MailerAssertionsTrait;
    use SignsInUsers;

    protected static ?bool $alwaysBootKernel = false;

    private Client $client;
    private User $ana;

    protected function setUp(): void
    {
        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->ana = $this->createUser('ana@example.com', 'Nuestra casa');
        self::getContainer()->get('cache.rate_limiter')->clear();
    }

    public function testTheLinkStaysTheSameUntilItIsShared(): void
    {
        $this->signIn($this->client, $this->ana);
        $first = $this->invite($this->client);
        self::assertResponseStatusCodeSame(201);
        self::assertMatchesRegularExpression('/^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/', $first['code']);
        self::assertSame('https://localhost/unirse/'.$first['code'], $first['url']);
        self::assertFalse($first['shared']);

        $again = $this->invite($this->client);
        self::assertSame($first['code'], $again['code'], 'opening the sheet again shows the same link');

        $this->client->request('POST', '/api/household/invites/'.$first['id'].'/shared');
        self::assertResponseStatusCodeSame(204);
        $next = $this->invite($this->client);
        self::assertNotSame($first['code'], $next['code'], 'once shared, the next link is new');

        /** @var list<array{code: string, shared: bool}> $pending */
        $pending = $this->client->request('GET', '/api/household/invites')->toArray();
        self::assertSame([$next['code'], $first['code']], array_column($pending, 'code'));
        self::assertSame([false, true], array_column($pending, 'shared'));
    }

    public function testAnInviteIsEmailedWithItsLink(): void
    {
        $this->signIn($this->client, $this->ana);
        $invite = $this->invite($this->client, 'Leo@Example.com');
        self::assertResponseStatusCodeSame(201);
        self::assertSame('leo@example.com', $invite['email']);
        self::assertTrue($invite['shared'], 'an emailed invite shows as pending');

        $email = self::getMailerMessage();
        self::assertInstanceOf(Email::class, $email);
        self::assertSame('leo@example.com', $email->getTo()[0]->getAddress());
        self::assertSame('Ana te invita a «Nuestra casa» en Tabooki', $email->getSubject());
        self::assertStringContainsString($invite['url'], (string) $email->getTextBody());
    }

    public function testSomeoneWithoutAnAccountSignsUpIntoTheHousehold(): void
    {
        $code = $this->inviteCode();
        $this->recipe($this->ana->getHousehold(), 'https://example.com/lentejas');
        $this->flush();

        $guest = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $preview = $this->preview($guest, strtolower(str_replace('-', '', $code)));
        self::assertSame('Nuestra casa', $preview['householdName']);
        self::assertSame('Ana', $preview['invitedBy']);
        self::assertSame(['Ana'], $preview['members']);
        self::assertSame(1, $preview['recipeCount']);
        self::assertNull($preview['recipesThatMove']);

        $guest->request('POST', '/api/invites/'.$code.'/sign-up', ['json' => ['displayName' => 'Leo', 'email' => 'ana@example.com', 'password' => 'leo-password']]);
        self::assertResponseStatusCodeSame(422);
        self::assertJsonContains(['violations' => [['propertyPath' => 'email', 'code' => 'email-taken']]]);

        /** @var array{token: string} $signedUp */
        $signedUp = $guest->request('POST', '/api/invites/'.$code.'/sign-up', ['json' => ['displayName' => 'Leo', 'email' => 'leo@example.com', 'password' => 'leo-password', 'locale' => 'en', 'device' => 'Pixel']])->toArray();
        $token = $signedUp['token'];
        self::assertResponseStatusCodeSame(201);
        self::assertStringStartsWith('tba_', $token);

        $me = $this->me($guest, $token);
        self::assertSame('Nuestra casa', $me['householdName']);
        self::assertSame('en', $me['locale']);
        self::assertSame(['Ana', 'Leo'], array_column($me['members'], 'displayName'));

        $guest->request('GET', '/api/invites/'.$code);
        self::assertResponseStatusCodeSame(404, 'an invite works once');
    }

    public function testJoiningAloneBringsTheRecipesAndLeavesTheRestBehind(): void
    {
        $code = $this->inviteCode();
        $this->recipe($this->ana->getHousehold(), 'https://example.com/lentejas');
        $leo = $this->createUser('leo@example.com', 'Casa de Leo');
        $leosHousehold = $leo->getHousehold()->getId()->toRfc4122();
        $this->recipe($leo->getHousehold(), 'https://example.com/lentejas', 'Lentejas de Leo');
        $this->recipe($leo->getHousehold(), 'https://example.com/pisto', 'Pisto');
        $this->recipe($leo->getHousehold(), null, 'Tortilla');
        self::getContainer()->get(EntityManagerInterface::class)->persist(new MealPlan($this->find(Household::class, $leosHousehold), new \DateTimeImmutable()));
        $this->flush();

        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($this->client, $leo);
        $preview = $this->preview($this->client, $code);
        self::assertSame(2, $preview['recipesThatMove'], 'the household already has the lentils');
        self::assertFalse($preview['alreadyMember']);

        $this->client->request('POST', '/api/invites/'.$code.'/accept');
        self::assertResponseStatusCodeSame(204);

        $me = $this->me($this->client);
        self::assertSame('Nuestra casa', $me['householdName']);
        self::assertSame(['Ana', 'Leo'], array_column($me['members'], 'displayName'));
        $titles = $this->titles($this->client);
        sort($titles);
        self::assertSame(['Lentejas', 'Pisto', 'Tortilla'], $titles);

        $sql = self::getContainer()->get(Connection::class);
        self::assertEquals(0, $sql->fetchOne('SELECT count(*) FROM household WHERE id = ?', [$leosHousehold]));
        self::assertEquals(0, $sql->fetchOne('SELECT count(*) FROM meal_plan WHERE household_id = ?', [$leosHousehold]));
    }

    public function testJoiningFromASharedHouseholdLeavesItsRecipesThere(): void
    {
        $code = $this->inviteCode();
        $leo = $this->createUser('leo@example.com', 'Casa de Leo');
        $this->createUser('eva@example.com', household: $leo->getHousehold());
        $this->recipe($leo->getHousehold(), 'https://example.com/pisto', 'Pisto');
        $this->flush();

        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($this->client, $leo);
        self::assertSame(0, $this->preview($this->client, $code)['recipesThatMove']);
        $this->client->request('POST', '/api/invites/'.$code.'/accept');
        self::assertResponseStatusCodeSame(204);
        self::assertSame([], $this->titles($this->client));

        $eva = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($eva, $this->find(User::class, 'eva@example.com'));
        self::assertSame(['Pisto'], $this->titles($eva));
        self::assertSame(['Eva'], array_column($this->me($eva)['members'], 'displayName'));
    }

    public function testACancelledInviteStopsWorking(): void
    {
        $this->signIn($this->client, $this->ana);
        $invite = $this->invite($this->client);

        $other = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($other, $this->createUser('leo@example.com', 'Casa de Leo'));
        $other->request('DELETE', '/api/household/invites/'.$invite['id']);
        self::assertResponseStatusCodeSame(404, "another household's invite");

        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($this->client, $this->ana);
        $this->client->request('DELETE', '/api/household/invites/'.$invite['id']);
        self::assertResponseStatusCodeSame(204);
        $this->client->request('GET', '/api/invites/'.$invite['code']);
        self::assertResponseStatusCodeSame(404);
    }

    public function testManagingInvitesNeedsSignIn(): void
    {
        $this->client->request('POST', '/api/household/invites', ['json' => []]);
        self::assertResponseStatusCodeSame(401);
        $this->client->request('POST', '/api/invites/K7P-2QX/accept');
        self::assertResponseStatusCodeSame(401);
    }

    private function inviteCode(): string
    {
        $client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($client, $this->ana);

        return $this->invite($client)['code'];
    }

    /** @return array{id: string, code: string, url: string, email: ?string, shared: bool} */
    private function invite(Client $client, ?string $email = null): array
    {
        /** @var array{id: string, code: string, url: string, email: ?string, shared: bool} $json */
        $json = $client->request('POST', '/api/household/invites', ['json' => null === $email ? [] : ['email' => $email]])->toArray();

        return $json;
    }

    /** @return array{householdName: string, invitedBy: string, members: list<string>, recipeCount: int, recipesThatMove: ?int, alreadyMember: bool} */
    private function preview(Client $client, string $code): array
    {
        /** @var array{householdName: string, invitedBy: string, members: list<string>, recipeCount: int, recipesThatMove: ?int, alreadyMember: bool} $json */
        $json = $client->request('GET', '/api/invites/'.$code)->toArray();

        return $json;
    }

    /** @return array{householdName: string, locale: string, members: list<array{displayName: string}>} */
    private function me(Client $client, ?string $token = null): array
    {
        /** @var array{householdName: string, locale: string, members: list<array{displayName: string}>} $json */
        $json = $client->request('GET', '/api/me', null === $token ? [] : ['headers' => ['Authorization' => 'Bearer '.$token]])->toArray();

        return $json;
    }

    /** @return list<string> */
    private function titles(Client $client): array
    {
        /** @var list<array{title: string}> $recipes */
        $recipes = $client->request('GET', '/api/recipes')->toArray();

        return array_column($recipes, 'title');
    }

    private function recipe(Household $household, ?string $url, string $title = 'Lentejas'): void
    {
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $household = $em->find(Household::class, $household->getId());
        self::assertNotNull($household);
        $recipe = new Recipe();
        $recipe->assignHousehold($household);
        $recipe->setTitle($title);
        if (null !== $url) {
            $source = new Source($household, $url, $url, SourcePlatform::Web);
            $em->persist($source);
            $recipe->setSource($source);
        }
        $recipe->markExtracted('eu.amazon.nova-pro-v1:0', 0.9, false);
        $em->persist($recipe);
    }

    private function flush(): void
    {
        self::getContainer()->get(EntityManagerInterface::class)->flush();
    }

    /**
     * @template T of object
     *
     * @param class-string<T> $class
     *
     * @return T
     */
    private function find(string $class, string $idOrEmail): object
    {
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $found = User::class === $class ? $em->getRepository(User::class)->findOneBy(['email' => $idOrEmail]) : $em->find($class, $idOrEmail);
        self::assertInstanceOf($class, $found);

        return $found;
    }
}
