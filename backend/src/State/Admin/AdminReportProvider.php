<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\Admin\AdminReport;
use App\Entity\PackReport;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Uid\Uuid;

/**
 * Lists households' reports, and marks one resolved (the household isn't told: the fix reaches
 * it with the pack).
 *
 * @implements ProviderInterface<AdminReport>
 * @implements ProcessorInterface<mixed, AdminReport>
 */
final readonly class AdminReportProvider implements ProviderInterface, ProcessorInterface
{
    private const int RESOLVED = 50;

    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    /** @return list<AdminReport> */
    public function provide(Operation $operation, array $uriVariables = [], array $context = []): array
    {
        $repository = $this->entityManager->getRepository(PackReport::class);
        /** @var list<PackReport> $open */
        $open = $repository->findBy(['resolvedAt' => null], ['createdAt' => 'DESC']);
        /** @var list<PackReport> $resolved */
        $resolved = $repository->createQueryBuilder('r')->where('r.resolvedAt IS NOT NULL')->orderBy('r.resolvedAt', 'DESC')->setMaxResults(self::RESOLVED)->getQuery()->getResult();

        return array_map(AdminReport::of(...), [...$open, ...$resolved]);
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): AdminReport
    {
        $id = $uriVariables['id'] ?? null;
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $report = \is_string($id) && Uuid::isValid($id) ? $this->entityManager->find(PackReport::class, Uuid::fromString($id)) : null;
        if (null === $report) {
            throw new NotFoundHttpException('Not Found');
        }
        $report->resolve();
        $this->entityManager->flush();

        return AdminReport::of($report);
    }
}
