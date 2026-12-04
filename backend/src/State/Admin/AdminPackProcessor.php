<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\ApiResource\Admin\AdminLinksResult;
use App\ApiResource\Admin\AdminPack;
use App\ApiResource\Admin\AdminPackRecipe;
use App\Dto\Admin\AdminLinksInput;
use App\Dto\Admin\AdminOrderInput;
use App\Dto\Admin\AdminPackInput;
use App\Dto\Admin\AdminRetireInput;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Enum\Language;
use App\Enum\SourceStatus;
use App\Library\PackAuthoring;
use App\Media\MediaStorage;
use App\Message\ExtractSource;
use App\Repository\PackRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Everything an admin does to a pack and its recipes in the back office (see AdminPack's
 * operations). Each answers the pack as it is now.
 *
 * @implements ProcessorInterface<mixed, AdminPack|AdminLinksResult|null>
 */
final readonly class AdminPackProcessor implements ProcessorInterface
{
    private const array COVER_TYPES = [\IMAGETYPE_JPEG => 'jpg', \IMAGETYPE_PNG => 'png', \IMAGETYPE_WEBP => 'webp'];
    private const int COVER_MAX_BYTES = 5 * 1024 * 1024;

    public function __construct(
        private AdminPackProvider $provider,
        private PackAuthoring $authoring,
        private PackRepository $packs,
        private EntityManagerInterface $entityManager,
        private MediaStorage $media,
        private MessageBusInterface $bus,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): AdminPack|AdminLinksResult|null
    {
        $id = $uriVariables['id'] ?? null;

        return match ($operation->getName()) {
            'admin_pack_create' => $this->create($data),
            'admin_pack_update' => $this->update($this->provider->pack($id), $data),
            'admin_pack_order' => $this->order($data),
            'admin_pack_cover' => $this->cover($this->provider->pack($id), $context['request'] ?? null),
            'admin_pack_links' => $this->links($this->provider->pack($id), $data),
            'admin_pack_recipes_order' => $this->recipesOrder($this->provider->pack($id), $data),
            'admin_pack_publish' => $this->publish($this->provider->pack($id)),
            'admin_pack_discard' => $this->discard($this->provider->pack($id)),
            'admin_pack_retire' => $this->retire($this->provider->pack($id)),
            'admin_pack_recipe_ready' => $this->ready($this->packRecipe($id)),
            'admin_pack_recipe_retire' => $this->retireRecipe($this->packRecipe($id), $data),
            'admin_pack_recipe_extract' => $this->extract($this->packRecipe($id)),
            'admin_pack_recipe_delete' => $this->delete($this->packRecipe($id)),
            default => throw new \LogicException('No such operation: '.$operation->getName()),
        };
    }

    private function create(mixed $input): AdminPack
    {
        \assert($input instanceof AdminPackInput);
        if (null === $input->title) {
            throw new UnprocessableEntityHttpException('A pack needs a title.');
        }

        return $this->provider->detail($this->authoring->create($input->title, Language::from($input->language ?? 'es'), $input->description ?? ''));
    }

    private function update(Pack $pack, mixed $input): AdminPack
    {
        \assert($input instanceof AdminPackInput);
        if (null !== $input->title) {
            $pack->setTitle(trim($input->title));
        }
        if (null !== $input->description) {
            $pack->setDescription($input->description);
        }
        if (null !== $input->language) {
            $pack->setLanguage(Language::from($input->language));
        }
        $this->entityManager->flush();

        return $this->provider->detail($pack);
    }

    private function order(mixed $input): null
    {
        \assert($input instanceof AdminOrderInput);
        foreach ($input->ids as $position => $id) {
            $this->packs->find(Uuid::fromString($id))?->setPosition($position);
        }
        $this->entityManager->flush();

        return null;
    }

    private function recipesOrder(Pack $pack, mixed $input): AdminPack
    {
        \assert($input instanceof AdminOrderInput);
        $positions = array_flip($input->ids);
        foreach ($pack->getRecipes() as $packRecipe) {
            $position = $positions[$packRecipe->getId()->toRfc4122()] ?? null;
            if (null !== $position) {
                $packRecipe->setPosition($position);
            }
        }
        $this->entityManager->flush();

        return $this->provider->detail($pack);
    }

    private function cover(Pack $pack, mixed $request): AdminPack
    {
        $file = $request instanceof Request ? $request->files->get('file') : null;
        if (!$file instanceof UploadedFile || !$file->isValid()) {
            throw new UnprocessableEntityHttpException('Send the image as a "file" field.');
        }
        $size = $file->getSize();
        $info = $size > 0 && $size <= self::COVER_MAX_BYTES ? @getimagesize($file->getPathname()) : false;
        $extension = false === $info ? null : (self::COVER_TYPES[$info[2]] ?? null);
        if (null === $extension) {
            throw new UnprocessableEntityHttpException('The cover must be a JPEG, PNG or WebP image of up to 5 MB.');
        }
        $contents = (string) file_get_contents($file->getPathname());
        $path = \sprintf('%s/cover-%s.%s', $pack->getHousehold()->getId()->toRfc4122(), substr(hash('sha256', $contents), 0, 16), $extension);
        $this->media->write($path, $contents);
        $previous = $pack->getCoverPath();
        $pack->setCoverPath($path);
        $this->entityManager->flush();
        if (null !== $previous && $previous !== $path) {
            $this->media->delete($previous);
        }

        return $this->provider->detail($pack);
    }

    private function links(Pack $pack, mixed $input): AdminLinksResult
    {
        \assert($input instanceof AdminLinksInput);
        $urls = [];
        foreach ($input->urls as $text) {
            foreach (preg_split('/\s+/', trim($text)) ?: [] as $url) {
                $urls[] = $url;
            }
        }
        $added = $this->authoring->addLinks($pack, array_values(array_unique(array_filter($urls))));
        $result = new AdminLinksResult();
        $result->added = array_map(AdminPackRecipe::of(...), $added['added']);
        $result->already = $added['already'];
        $result->invalid = $added['invalid'];

        return $result;
    }

    private function publish(Pack $pack): AdminPack
    {
        $this->authoring->publish($pack);

        return $this->provider->detail($pack);
    }

    private function discard(Pack $pack): AdminPack
    {
        foreach ($pack->getRecipes() as $packRecipe) {
            $packRecipe->discardChanges();
        }
        $this->entityManager->flush();

        return $this->provider->detail($pack);
    }

    private function retire(Pack $pack): AdminPack
    {
        $this->authoring->retire($pack);

        return $this->provider->detail($pack);
    }

    private function ready(PackRecipe $packRecipe): AdminPack
    {
        if ('review' !== $packRecipe->state()) {
            throw new ConflictHttpException('Only an extracted recipe waiting for a look can be marked ready.');
        }
        $this->authoring->markReady($packRecipe);

        return $this->provider->detail($packRecipe->getPack());
    }

    private function retireRecipe(PackRecipe $packRecipe, mixed $input): AdminPack
    {
        \assert($input instanceof AdminRetireInput);
        if (!$packRecipe->isPublished()) {
            throw new ConflictHttpException('Only a published recipe is retired: delete a draft instead.');
        }
        $packRecipe->retireOnPublish($input->retire);
        $this->entityManager->flush();

        return $this->provider->detail($packRecipe->getPack());
    }

    /** Again from the link, with the current model: only before households have it (then, fix it by hand). */
    private function extract(PackRecipe $packRecipe): AdminPack
    {
        if (!\in_array($packRecipe->state(), ['review', 'ready', 'failed'], true)) {
            throw new ConflictHttpException('Only an unpublished recipe is extracted again.');
        }
        $source = $packRecipe->getSource();
        $packRecipe->discardChanges();
        $source->setStatus(SourceStatus::Pending);
        $this->entityManager->flush();
        $this->bus->dispatch(new ExtractSource($source->getId()->toRfc4122(), $packRecipe->recipe()?->getId()->toRfc4122()));

        return $this->provider->detail($packRecipe->getPack());
    }

    private function delete(PackRecipe $packRecipe): null
    {
        if ($packRecipe->isPublished() || 'retired' === $packRecipe->state()) {
            throw new ConflictHttpException('Households have had this recipe: retire it instead.');
        }
        // The link and its recipe go with it (they live in the pack's own household).
        $this->entityManager->remove($packRecipe->getSource());
        $recipe = $packRecipe->recipe();
        if (null !== $recipe) {
            $this->entityManager->remove($recipe);
        }
        $this->entityManager->remove($packRecipe);
        $this->entityManager->flush();

        return null;
    }

    private function packRecipe(mixed $id): PackRecipe
    {
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $packRecipe = \is_string($id) && Uuid::isValid($id) ? $this->entityManager->find(PackRecipe::class, Uuid::fromString($id)) : null;

        return $packRecipe ?? throw new NotFoundHttpException('Not Found');
    }
}
