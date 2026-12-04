<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Pack;
use App\Enum\Language;
use App\Enum\PackStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Pack> */
final class PackRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Pack::class);
    }

    /**
     * What households can add: those in the reader's language first, then in the admins' order.
     *
     * @return list<Pack>
     */
    public function published(Language $reader): array
    {
        /** @var list<Pack> $packs */
        $packs = $this->findBy(['status' => PackStatus::Published], ['position' => 'ASC', 'createdAt' => 'ASC']);
        usort($packs, static fn (Pack $a, Pack $b): int => ($a->getLanguage() !== $reader) <=> ($b->getLanguage() !== $reader));

        return $packs;
    }
}
