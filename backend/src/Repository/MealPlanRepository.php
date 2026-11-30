<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Household;
use App\Entity\MealPlan;
use App\Entity\MealPlanEntry;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<MealPlan> */
final class MealPlanRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, MealPlan::class);
    }

    public function findForWeek(Household $household, \DateTimeImmutable $anyDay): ?MealPlan
    {
        return $this->findOneBy(['household' => $household, 'weekStart' => MealPlan::mondayOf($anyDay)]);
    }

    /**
     * When each recipe was last planned in the days before a date (other weeks' plans), leaving
     * out meals that weren't cooked: a dish that was skipped can come back sooner.
     *
     * @return array<string, \DateTimeImmutable> by recipe id
     */
    public function lastPlanned(Household $household, \DateTimeImmutable $before, int $days): array
    {
        $query = $this->lastDates($household)
            ->andWhere('e.date >= :from AND e.date < :to')
            ->andWhere('e.cooked IS NULL OR e.cooked = true')
            ->setParameter('from', $before->modify(\sprintf('-%d days', $days)), Types::DATE_IMMUTABLE)
            ->setParameter('to', $before, Types::DATE_IMMUTABLE);

        return $this->merged($this->byRecipe($query), $this->byRecipe($this->asSides($query)));
    }

    /**
     * The last day each recipe was cooked, up to and including a day (usually today). Cooked is
     * what the household said (cook mode's end, a rating), or a past meal nobody said wasn't;
     * not today's meal until it's done, and not leftovers, which aren't cooked again.
     *
     * @return array<string, \DateTimeImmutable> by recipe id
     */
    public function lastCooked(Household $household, \DateTimeImmutable $upTo): array
    {
        $query = $this->lastDates($household)
            ->andWhere('e.leftoverOf IS NULL')
            ->andWhere('(e.cooked = true AND e.date <= :to) OR (e.cooked IS NULL AND e.date < :to)')
            ->setParameter('to', $upTo, Types::DATE_IMMUTABLE);

        return $this->merged($this->byRecipe($query), $this->byRecipe($this->asSides($query)));
    }

    /**
     * Mains and the second dish they were eaten with, and how that went: the best rating either
     * dish got that time (null if never rated), for the planner to propose good pairs again.
     *
     * @return array<string, array<string, ?int>> by main recipe id, then side recipe id
     */
    public function pairings(Household $household): array
    {
        /** @var list<array{main: string, side: string, sideRating: ?int, rating: ?int}> $rows */
        $rows = $this->getEntityManager()->createQueryBuilder()
            ->select('IDENTITY(e.recipe) AS main', 'IDENTITY(e.side) AS side', 'MAX(e.sideRating) AS sideRating', 'MAX(e.rating) AS rating')
            ->from(MealPlanEntry::class, 'e')
            ->join('e.plan', 'p')
            ->where('p.household = :household')
            ->andWhere('p.proposedAt IS NOT NULL')
            ->andWhere('e.recipe IS NOT NULL AND e.side IS NOT NULL')
            ->andWhere('e.cooked IS NULL OR e.cooked = true')
            ->groupBy('e.recipe', 'e.side')
            ->setParameter('household', $household->getId(), 'uuid')
            ->getQuery()->getArrayResult();

        $pairs = [];
        foreach ($rows as $row) {
            $rating = null === $row['sideRating'] && null === $row['rating'] ? null : max((int) $row['sideRating'], (int) $row['rating']);
            $pairs[(string) $row['main']][(string) $row['side']] = $rating;
        }

        return $pairs;
    }

    /** The same query about the meals' second dishes. */
    private function asSides(QueryBuilder $query): QueryBuilder
    {
        $sides = clone $query;

        return $sides->select('IDENTITY(e.side) AS recipe', 'MAX(e.date) AS last')
            ->andWhere('e.side IS NOT NULL')
            ->resetDQLPart('groupBy')->groupBy('e.side');
    }

    /**
     * @param array<string, \DateTimeImmutable> $a
     * @param array<string, \DateTimeImmutable> $b
     *
     * @return array<string, \DateTimeImmutable> the later date of each recipe
     */
    private function merged(array $a, array $b): array
    {
        foreach ($b as $id => $date) {
            $a[$id] = isset($a[$id]) && $a[$id] > $date ? $a[$id] : $date;
        }

        return $a;
    }

    private function lastDates(Household $household): QueryBuilder
    {
        return $this->getEntityManager()->createQueryBuilder()
            ->select('IDENTITY(e.recipe) AS recipe', 'MAX(e.date) AS last')
            ->from(MealPlanEntry::class, 'e')
            ->join('e.plan', 'p')
            ->where('p.household = :household')
            // Meals chosen for a week not planned yet aren't on a menu.
            ->andWhere('p.proposedAt IS NOT NULL')
            ->andWhere('e.recipe IS NOT NULL')
            ->groupBy('e.recipe')
            ->setParameter('household', $household->getId(), 'uuid');
    }

    /** @return array<string, \DateTimeImmutable> by recipe id */
    private function byRecipe(QueryBuilder $query): array
    {
        /** @var list<array{recipe: string, last: string}> $rows */
        $rows = $query->getQuery()->getArrayResult();

        $last = [];
        foreach ($rows as $row) {
            $last[(string) $row['recipe']] = new \DateTimeImmutable($row['last']);
        }

        return $last;
    }
}
