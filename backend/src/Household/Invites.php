<?php

declare(strict_types=1);

namespace App\Household;

use App\Entity\Household;
use App\Entity\HouseholdInvite;
use App\Entity\User;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/**
 * Inviting people into a household ("v3 · Invitar (sheet)") and joining one ("v3 · Unirse a
 * una casa"). Someone who joins brings their recipes when they were alone in their old
 * household, which then goes away with its menus, lists and taste; someone who leaves others
 * behind comes alone.
 */
final readonly class Invites
{
    /** No 0/O, 1/I/L: codes are read and typed by people. */
    private const string ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private UserPasswordHasherInterface $hasher,
        private MailerInterface $mailer,
        private LoggerInterface $logger,
        #[Autowire('%env(DEFAULT_URI)%')]
        private string $appUrl,
    ) {
    }

    /**
     * Invites not used and not expired yet, newest first.
     *
     * @return list<HouseholdInvite>
     */
    public function pending(Household $household): array
    {
        /** @var list<HouseholdInvite> $invites */
        $invites = $this->entityManager->createQueryBuilder()
            ->select('i')->from(HouseholdInvite::class, 'i')
            ->where('i.household = :household AND i.acceptedAt IS NULL AND i.expiresAt > :now')
            ->setParameter('household', $household->getId(), 'uuid')
            ->setParameter('now', new \DateTimeImmutable())
            ->orderBy('i.createdAt', 'DESC')->addOrderBy('i.id', 'DESC')
            ->getQuery()->getResult();

        return $invites;
    }

    /** The link the invite sheet shows: the newest one not shared or emailed yet, or a new one. */
    public function current(User $user): HouseholdInvite
    {
        foreach ($this->pending($user->getHousehold()) as $invite) {
            if (null === $invite->getSharedAt() && null === $invite->getEmail()) {
                return $invite;
            }
        }

        return $this->create($user, null);
    }

    /** A new invite sent to this address, in the inviter's language. */
    public function email(User $user, string $address): HouseholdInvite
    {
        $invite = $this->create($user, mb_strtolower(trim($address)));
        $en = 'en' === $user->getLocale();
        $household = $user->getHousehold()->getName();
        $subject = $en
            ? \sprintf('%s invites you to "%s" on Tabooki', $user->getDisplayName(), $household)
            : \sprintf('%s te invita a «%s» en Tabooki', $user->getDisplayName(), $household);
        $body = $en
            ? \sprintf("Hi,\n\n%s invites you to their home on Tabooki, \"%s\": you'll share the recipes, each week's menu and the shopping list.\n\nTo join, open this link:\n\n%s\n\nIt works for one person and expires in 7 days.\n\nTabooki", $user->getDisplayName(), $household, $this->url($invite))
            : \sprintf("Hola:\n\n%s te invita a su casa en Tabooki, «%s»: compartiréis las recetas, el menú de cada semana y la lista de la compra.\n\nPara unirte, abre este enlace:\n\n%s\n\nSirve para una persona y caduca en 7 días.\n\nTabooki", $user->getDisplayName(), $household, $this->url($invite));
        try {
            $this->mailer->send(new Email()->to(new Address((string) $invite->getEmail()))->subject($subject)->text($body));
        } catch (TransportExceptionInterface $e) {
            // Only when sending synchronously; queued emails fail (and retry) in the worker.
            $this->logger->error('Could not send a household invite: {error}', ['error' => $e->getMessage()]);
        }

        return $invite;
    }

    public function markShared(HouseholdInvite $invite): void
    {
        $invite->markShared();
        $this->entityManager->flush();
    }

    public function cancel(HouseholdInvite $invite): void
    {
        $this->entityManager->remove($invite);
        $this->entityManager->flush();
    }

    /** One of the household's pending invites, by id. */
    public function findPending(Household $household, string $id): ?HouseholdInvite
    {
        foreach ($this->pending($household) as $invite) {
            if ($invite->getId()->toRfc4122() === $id) {
                return $invite;
            }
        }

        return null;
    }

    /** The invite behind a code as people type it ("k7p-2qx", "K7P2QX"), if it still works. */
    public function find(string $code): ?HouseholdInvite
    {
        $code = strtoupper((string) preg_replace('/[^0-9A-Za-z]/', '', $code));
        if (6 !== \strlen($code)) {
            return null;
        }
        $invite = $this->entityManager->getRepository(HouseholdInvite::class)->findOneBy(['code' => $code]);

        return null !== $invite && $invite->isUsable(new \DateTimeImmutable()) ? $invite : null;
    }

    public function url(HouseholdInvite $invite): string
    {
        // DEFAULT_URI is e.g. https://app.tabooki.xyz:443; links read better without the default port.
        return rtrim((string) preg_replace('#^(https://[^/:]+):443(?=/|$)#', '$1', $this->appUrl), '/').'/unirse/'.$invite->getDisplayCode();
    }

    /**
     * Oldest first.
     *
     * @return list<User>
     */
    public function members(Household $household): array
    {
        return $this->entityManager->getRepository(User::class)->findBy(['household' => $household], ['createdAt' => 'ASC']);
    }

    public function recipeCount(Household $household): int
    {
        return self::count($this->connection()->fetchOne('SELECT count(*) FROM recipe WHERE household_id = ?', [$household->getId()->toRfc4122()]));
    }

    /** How many of the user's recipes would come along if they joined: none unless they're alone where they are. */
    public function recipesThatMove(User $user, Household $to): int
    {
        $from = $user->getHousehold();
        if ($from->getId()->equals($to->getId()) || \count($this->members($from)) > 1) {
            return 0;
        }

        return self::count($this->connection()->fetchOne(
            'SELECT count(*) FROM recipe r LEFT JOIN source s ON s.id = r.source_id
             WHERE r.household_id = :from AND (s.id IS NULL OR NOT EXISTS (
                 SELECT 1 FROM source t WHERE t.household_id = :to AND t.normalized_url = s.normalized_url))',
            ['from' => $from->getId()->toRfc4122(), 'to' => $to->getId()->toRfc4122()],
        ));
    }

    /** Moves the user into the invite's household (see the class comment for what comes along). */
    public function accept(HouseholdInvite $invite, User $user): void
    {
        $from = $user->getHousehold();
        $to = $invite->getHousehold();
        if ($from->getId()->equals($to->getId())) {
            return;
        }
        $alone = 1 === \count($this->members($from));
        $ids = ['from' => $from->getId()->toRfc4122(), 'to' => $to->getId()->toRfc4122()];

        $this->entityManager->wrapInTransaction(function () use ($alone, $ids, $invite, $user, $to): void {
            $sql = $this->connection();
            if ($alone) {
                // A link the household already has stays theirs: the newcomer's copy goes with the old household.
                $sql->executeStatement('UPDATE source s SET household_id = :to WHERE household_id = :from AND NOT EXISTS (
                    SELECT 1 FROM source t WHERE t.household_id = :to AND t.normalized_url = s.normalized_url)', $ids);
                $sql->executeStatement('UPDATE recipe SET household_id = :to WHERE household_id = :from AND (
                    source_id IS NULL OR source_id IN (SELECT id FROM source WHERE household_id = :to))', $ids);
                // What the newcomer made of the recipes they bring (favourite, rating) comes with them.
                $sql->executeStatement("UPDATE library_entry e SET household_id = :to FROM recipe r
                    WHERE e.recipe_id = r.id AND r.household_id = :to AND e.household_id = :from AND e.origin = 'own'", $ids);
                $sql->executeStatement('UPDATE extraction_run SET household_id = :to WHERE household_id = :from AND
                    source_id IN (SELECT id FROM source WHERE household_id = :to)', $ids);
                $sql->executeStatement('UPDATE ingredient i SET household_id = :to WHERE household_id = :from AND NOT EXISTS (
                    SELECT 1 FROM ingredient t WHERE t.household_id = :to AND t.canonical_key = i.canonical_key)', $ids);
            }
            $sql->executeStatement('UPDATE "user" SET household_id = :to WHERE id = :user', ['to' => $ids['to'], 'user' => $user->getId()->toRfc4122()]);
            if ($alone) {
                // Everything left (menus, lists, taste, duplicates) goes with it (ON DELETE CASCADE).
                $sql->executeStatement('DELETE FROM household WHERE id = :from', ['from' => $ids['from']]);
            }
            $user->moveTo($to);
            $invite->accept($user);
            $this->entityManager->flush();
        });
    }

    /** A new account, straight into the invite's household. The caller checks the address is free. */
    public function signUp(HouseholdInvite $invite, string $displayName, string $email, #[\SensitiveParameter] string $password, string $locale): User
    {
        $user = new User($email, trim($displayName), $invite->getHousehold(), \in_array($locale, User::LOCALES, true) ? $locale : 'es');
        $user->setPassword($this->hasher->hashPassword($user, $password));
        $this->entityManager->persist($user);
        $invite->accept($user);
        $this->entityManager->flush();

        return $user;
    }

    private function create(User $user, ?string $email): HouseholdInvite
    {
        $repository = $this->entityManager->getRepository(HouseholdInvite::class);
        do {
            $code = '';
            for ($i = 0; $i < 6; ++$i) {
                $code .= self::ALPHABET[random_int(0, \strlen(self::ALPHABET) - 1)];
            }
        } while (null !== $repository->findOneBy(['code' => $code]));

        $invite = new HouseholdInvite($user->getHousehold(), $user, $code, $email);
        $this->entityManager->persist($invite);
        $this->entityManager->flush();

        return $invite;
    }

    private static function count(mixed $value): int
    {
        return is_numeric($value) ? (int) $value : 0;
    }

    private function connection(): Connection
    {
        return $this->entityManager->getConnection();
    }
}
