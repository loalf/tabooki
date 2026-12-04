<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\Admin\AdminPackRecipe;
use App\ApiResource\Admin\AdminRecipe;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Extraction\Evidence;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Serializer\Normalizer\NormalizerInterface;
use Symfony\Component\Uid\Uuid;

/** @implements ProviderInterface<AdminRecipe> */
final readonly class AdminRecipeProvider implements ProviderInterface
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private NormalizerInterface $normalizer,
    ) {
    }

    public function provide(Operation $operation, array $uriVariables = [], array $context = []): AdminRecipe
    {
        return $this->view($this->packRecipe($uriVariables['id'] ?? null));
    }

    /** The pack recipe of a recipe id: only pack recipes are the back office's. */
    public function packRecipe(mixed $id): PackRecipe
    {
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $recipe = \is_string($id) && Uuid::isValid($id) ? $this->entityManager->find(Recipe::class, Uuid::fromString($id)) : null;
        $source = $recipe?->getSource();
        $packRecipe = null === $source ? null : $this->entityManager->getRepository(PackRecipe::class)->findOneBy(['source' => $source]);

        return $packRecipe ?? throw new NotFoundHttpException('Not Found');
    }

    public function view(PackRecipe $packRecipe): AdminRecipe
    {
        $recipe = $packRecipe->recipe();
        \assert(null !== $recipe);
        $evidence = Evidence::fromSource($packRecipe->getSource());
        /** @var array<string, mixed> $normalized */
        $normalized = $this->normalizer->normalize($recipe, 'json', ['groups' => ['recipe:read'], 'resource_class' => Recipe::class]);

        $view = new AdminRecipe();
        $view->id = $recipe->getId()->toRfc4122();
        $view->packRecipe = AdminPackRecipe::of($packRecipe);
        $view->pack = ['id' => $packRecipe->getPack()->getId()->toRfc4122(), 'title' => $packRecipe->getPack()->getTitle()];
        $view->recipe = $normalized;
        $view->corrections = $packRecipe->getCorrections();
        $view->caption = $evidence->description;
        $view->transcript = $evidence->transcript;
        $view->extractedBy = $recipe->getExtractedBy();
        $view->confidence = $recipe->getConfidence();
        $view->extractedAt = $recipe->getExtractedAt();

        return $view;
    }
}
