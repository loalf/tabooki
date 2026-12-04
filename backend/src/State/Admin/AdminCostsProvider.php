<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\Admin\AdminCosts;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\Request;

/** @implements ProviderInterface<AdminCosts> */
final readonly class AdminCostsProvider implements ProviderInterface
{
    private const string EXTRACTION_STEPS = "('text', 'transcript', 'video', 'images')";

    public function __construct(private Connection $connection)
    {
    }

    public function provide(Operation $operation, array $uriVariables = [], array $context = []): AdminCosts
    {
        $request = $context['request'] ?? null;
        $month = $request instanceof Request ? $request->query->getString('month') : '';
        $from = 1 === preg_match('/^\d{4}-\d{2}$/', $month) ? \DateTimeImmutable::createFromFormat('!Y-m', $month) : false;
        $from = false === $from ? new \DateTimeImmutable('first day of this month midnight') : $from;
        $to = $from->modify('+1 month');
        $range = ['from' => $from->format('Y-m-d H:i:s'), 'to' => $to->format('Y-m-d H:i:s')];

        $costs = new AdminCosts();
        $costs->month = $from->format('Y-m');
        $costs->total = $this->sum('r.created_at >= :from AND r.created_at < :to', $range);
        $costs->previousMonth = $this->sum('r.created_at >= :from AND r.created_at < :to', ['from' => $from->modify('-1 month')->format('Y-m-d H:i:s'), 'to' => $range['from']]);
        $costs->allTime = $this->sum('TRUE', []);

        $rows = $this->connection->fetchAllAssociative(
            'SELECT p.id, p.title,
                    COUNT(DISTINCT r.source_id) FILTER (WHERE r.step IN '.self::EXTRACTION_STEPS.') AS extractions,
                    COALESCE(SUM(r.cost_usd) FILTER (WHERE r.step = \'text\'), 0) AS text,
                    COALESCE(SUM(r.cost_usd) FILTER (WHERE r.step IN (\'video\', \'transcript\', \'images\')), 0) AS video,
                    COALESCE(SUM(r.cost_usd) FILTER (WHERE r.step = \'translate\'), 0) AS translation,
                    COALESCE(SUM(r.cost_usd) FILTER (WHERE r.step NOT IN (\'text\', \'video\', \'transcript\', \'images\', \'translate\')), 0) AS other,
                    COALESCE(SUM(r.cost_usd), 0) AS total
               FROM extraction_run r JOIN pack p ON p.household_id = r.household_id
              WHERE r.created_at >= :from AND r.created_at < :to
           GROUP BY p.id, p.title
           ORDER BY total DESC',
            $range,
        );
        foreach ($rows as $row) {
            $costs->packs[] = [
                'id' => self::text($row['id']), 'title' => self::text($row['title']), 'extractions' => self::int($row['extractions']),
                'text' => self::usd($row['text']), 'video' => self::usd($row['video']), 'translation' => self::usd($row['translation']),
                'other' => self::usd($row['other']), 'total' => self::usd($row['total']),
            ];
            $costs->extractions += self::int($row['extractions']);
        }

        $failures = $this->connection->fetchAllAssociative(
            'SELECT s.url, s.platform, s.status_message, p.title, COALESCE(SUM(r.cost_usd), 0) AS cost
               FROM source s JOIN pack p ON p.household_id = s.household_id
               LEFT JOIN extraction_run r ON r.source_id = s.id
              WHERE s.status = \'failed\' AND s.created_at >= :from AND s.created_at < :to
           GROUP BY s.id, p.title ORDER BY s.created_at DESC',
            $range,
        );
        foreach ($failures as $row) {
            $costs->failures[] = ['url' => self::text($row['url']), 'platform' => self::text($row['platform']), 'pack' => self::text($row['title']), 'message' => null === $row['status_message'] ? null : self::text($row['status_message']), 'cost' => self::usd($row['cost'])];
        }
        $costs->failed = \count($costs->failures);
        $succeeded = $costs->extractions - $costs->failed;
        $costs->perRecipe = $succeeded > 0 ? round($costs->total / $succeeded, 4) : null;

        return $costs;
    }

    /** @param array<string, string> $parameters */
    private function sum(string $where, array $parameters): float
    {
        return self::usd($this->connection->fetchOne('SELECT COALESCE(SUM(r.cost_usd), 0) FROM extraction_run r JOIN pack p ON p.household_id = r.household_id WHERE '.$where, $parameters));
    }

    private static function usd(mixed $value): float
    {
        return is_numeric($value) ? round((float) $value, 6) : 0.0;
    }

    private static function text(mixed $value): string
    {
        return \is_scalar($value) ? (string) $value : '';
    }

    private static function int(mixed $value): int
    {
        return is_numeric($value) ? (int) $value : 0;
    }
}
