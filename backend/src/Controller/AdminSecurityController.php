<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\Admin;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** Signing in to the back office (the admin firewall in security.yaml), and who is signed in. */
final readonly class AdminSecurityController
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    #[Route('/api/admin/login', name: 'api_admin_login', methods: ['POST'])]
    public function login(#[CurrentUser] ?Admin $admin): Response
    {
        if (null === $admin) {
            return new JsonResponse(['error' => 'Send a JSON body with "email" and "password".'], Response::HTTP_BAD_REQUEST);
        }
        $admin->signedIn();
        $this->entityManager->flush();

        return self::me($admin);
    }

    #[Route('/api/admin/me', name: 'api_admin_me', methods: ['GET'])]
    public function current(#[CurrentUser] Admin $admin): JsonResponse
    {
        return self::me($admin);
    }

    #[Route('/api/admin/logout', name: 'api_admin_logout', methods: ['POST'])]
    public function logout(): never
    {
        throw new \LogicException('Intercepted by the logout key on the admin firewall.');
    }

    private static function me(Admin $admin): JsonResponse
    {
        return new JsonResponse(['id' => $admin->getId()->toRfc4122(), 'email' => $admin->getEmail(), 'name' => $admin->getName()]);
    }
}
