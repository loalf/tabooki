<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Admin;
use App\Repository\AdminRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/** The back office has no sign-up: admins are made here. Run it again to change one's password. */
#[AsCommand(name: 'app:admin:create', description: 'Create a back office admin, or set its password')]
final readonly class CreateAdminCommand
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private AdminRepository $admins,
        private UserPasswordHasherInterface $hasher,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'Email address, used to sign in')] string $email,
        #[Option(description: 'Name shown in the back office')] ?string $name = null,
        #[Option(description: 'Password (prompted if omitted)')] ?string $password = null,
    ): int {
        if (false === filter_var($email, \FILTER_VALIDATE_EMAIL)) {
            $io->error(\sprintf('"%s" is not a valid email address.', $email));

            return Command::INVALID;
        }
        $password ??= $io->askHidden('Password (min. 12 characters)');
        if (!\is_string($password) || mb_strlen($password) < 12) {
            $io->error('The password must have at least 12 characters.');

            return Command::INVALID;
        }
        $admin = $this->admins->findOneByEmail($email);
        $new = null === $admin;
        $admin ??= new Admin($email, trim($name ?? '') ?: (string) strstr($email, '@', true));
        $admin->setPassword($this->hasher->hashPassword($admin, $password));
        $this->entityManager->persist($admin);
        $this->entityManager->flush();
        $io->success($new ? \sprintf('Admin %s created.', $admin->getEmail()) : \sprintf('Password of %s changed.', $admin->getEmail()));

        return Command::SUCCESS;
    }
}
