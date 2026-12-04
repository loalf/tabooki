<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Enum\Language;
use App\Library\Bundle\BundleException;
use App\Library\Bundle\ImportResult;
use App\Library\Bundle\PackBundle;
use App\Library\Bundle\PackExporter;
use App\Library\Bundle\PackImporter;
use App\Library\PackAuthoring;
use App\Repository\PackRepository;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/**
 * Writes recipe packs until the back office exists (docs/RECIPE-PACKS.md):
 *
 *   app:pack list
 *   app:pack create "Cenas rápidas" --language=es --description="Listas en 30 minutos…"
 *   app:pack add "Cenas rápidas" https://… https://…   (extraction runs in the worker)
 *   app:pack publish "Cenas rápidas" --ready-all       (every extracted recipe, unchecked: careful)
 *   app:pack export "Cenas rápidas" [file]             (a bundle: cenas-rapidas.tabooki-pack.zip)
 *   app:pack import file.tabooki-pack.zip [--into="Cenas rápidas"]
 */
#[AsCommand(name: 'app:pack', description: 'Create recipe packs, add links to them and publish them')]
final readonly class PackCommand
{
    public function __construct(
        private PackRepository $packs,
        private PackAuthoring $authoring,
        private PackExporter $exporter,
        private PackImporter $importer,
    ) {
    }

    /** @param list<string> $args */
    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'list, create, add, publish, export or import')] string $action,
        #[Argument(description: 'The pack (its title or id), then the links for "add" or the file for "export"; the file for "import"')] array $args = [],
        #[Option(description: 'For create: es or en')] string $language = 'es',
        #[Option(description: 'For create: one or two lines about it')] string $description = '',
        #[Option(description: 'For publish: mark every extracted recipe ready first')] bool $readyAll = false,
        #[Option(description: 'For import: the pack (title or id) to update from the file, instead of a new one')] ?string $into = null,
    ): int {
        if ('list' === $action) {
            $io->table(['Pack', 'Estado', 'Recetas'], array_map(static fn (Pack $p): array => [
                $p->getTitle(), $p->getStatus()->value,
                implode(' · ', array_map(static fn (PackRecipe $r): string => $r->getStatus()->value.(null === $r->recipe() ? ' (sin extraer)' : ''), $p->getRecipes())),
            ], $this->packs->findBy([], ['position' => 'ASC'])));

            return Command::SUCCESS;
        }
        if ('import' === $action) {
            return $this->import($io, $args[0] ?? null, $into);
        }
        $name = array_shift($args);
        if (null === $name) {
            $io->error('Name the pack.');

            return Command::INVALID;
        }
        if ('create' === $action) {
            $pack = $this->authoring->create($name, Language::from($language), $description);
            $io->success(\sprintf('Created "%s" (%s), a draft.', $pack->getTitle(), $pack->getId()->toRfc4122()));

            return Command::SUCCESS;
        }
        $pack = $this->find($name);
        if (null === $pack) {
            $io->error(\sprintf('No pack "%s".', $name));

            return Command::FAILURE;
        }

        if ('add' === $action) {
            $result = $this->authoring->addLinks($pack, $args);
            $io->success(\sprintf('%d links added (extracting in the worker), %d already in the pack, %d not links.', \count($result['added']), \count($result['already']), \count($result['invalid'])));

            return Command::SUCCESS;
        }
        if ('publish' === $action) {
            if ($readyAll) {
                $io->note(\sprintf('%d recipes marked ready.', $this->authoring->markAllReady($pack)));
            }
            $result = $this->authoring->publish($pack);
            $io->success(\sprintf('Published "%s": %d recipes added, %d retired.', $pack->getTitle(), $result['added'], $result['retired']));

            return Command::SUCCESS;
        }
        if ('export' === $action) {
            $file = $args[0] ?? PackExporter::fileName($pack);
            $written = $this->exporter->export($pack);
            $copied = @copy($written, $file);
            @unlink($written);
            if (!$copied) {
                $io->error(\sprintf('Can\'t write %s.', $file));

                return Command::FAILURE;
            }
            $io->success(\sprintf('Wrote "%s" to %s.', $pack->getTitle(), $file));

            return Command::SUCCESS;
        }
        $io->error('The action is list, create, add, publish, export or import.');

        return Command::INVALID;
    }

    private function import(SymfonyStyle $io, ?string $file, ?string $into): int
    {
        if (null === $file || !is_file($file)) {
            $io->error('Give the bundle\'s file.');

            return Command::INVALID;
        }
        $pack = null === $into ? null : $this->find($into);
        if (null !== $into && null === $pack) {
            $io->error(\sprintf('No pack "%s".', $into));

            return Command::FAILURE;
        }
        try {
            $bundle = PackBundle::read($file);
            $result = null === $pack ? $this->importer->import($bundle) : $this->importer->update($pack, $bundle);
        } catch (BundleException $e) {
            $io->error($e->getMessage());

            return Command::FAILURE;
        }
        $this->report($io, $result, null === $pack);

        return Command::SUCCESS;
    }

    private function report(SymfonyStyle $io, ImportResult $result, bool $new): void
    {
        foreach ($result->skipped as $skipped) {
            $io->warning(\sprintf('Skipped %s: %s', $skipped['url'], $skipped['reason']));
        }
        foreach ($result->inOtherPacks as $other) {
            $io->warning(\sprintf('%s is in "%s" too: households with both see it twice.', $other['url'], $other['pack']));
        }
        $io->success(\sprintf('%s "%s" (%s): %s Publish it to send it to households.', $new ? 'Imported' : 'Updated', $result->pack->getTitle(), $result->pack->getId()->toRfc4122(), $result->summary()));
    }

    private function find(string $name): ?Pack
    {
        return Uuid::isValid($name) ? $this->packs->find(Uuid::fromString($name)) : $this->packs->findOneBy(['title' => $name]);
    }
}
