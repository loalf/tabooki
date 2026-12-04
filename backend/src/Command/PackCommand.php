<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Enum\Language;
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
 */
#[AsCommand(name: 'app:pack', description: 'Create recipe packs, add links to them and publish them')]
final readonly class PackCommand
{
    public function __construct(
        private PackRepository $packs,
        private PackAuthoring $authoring,
    ) {
    }

    /** @param list<string> $args */
    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'list, create, add or publish')] string $action,
        #[Argument(description: 'The pack (its title or id), then the links for "add"')] array $args = [],
        #[Option(description: 'For create: es or en')] string $language = 'es',
        #[Option(description: 'For create: one or two lines about it')] string $description = '',
        #[Option(description: 'For publish: mark every extracted recipe ready first')] bool $readyAll = false,
    ): int {
        if ('list' === $action) {
            $io->table(['Pack', 'Estado', 'Recetas'], array_map(static fn (Pack $p): array => [
                $p->getTitle(), $p->getStatus()->value,
                implode(' · ', array_map(static fn (PackRecipe $r): string => $r->getStatus()->value.(null === $r->recipe() ? ' (sin extraer)' : ''), $p->getRecipes())),
            ], $this->packs->findBy([], ['position' => 'ASC'])));

            return Command::SUCCESS;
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
        $pack = Uuid::isValid($name) ? $this->packs->find(Uuid::fromString($name)) : $this->packs->findOneBy(['title' => $name]);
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
        $io->error('The action is list, create, add or publish.');

        return Command::INVALID;
    }
}
