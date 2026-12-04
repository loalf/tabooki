<?php

declare(strict_types=1);

namespace App\Controller;

use App\Library\Bundle\PackBundle;
use App\Library\Bundle\PackExporter;
use App\State\Admin\AdminPackProvider;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Routing\Attribute\Route;

/** Downloads a pack as a bundle (docs/RECIPE-PACKS.md, "Pack bundles"); the admin firewall guards it. */
#[AsController]
final readonly class AdminPackExportController
{
    public function __construct(
        private AdminPackProvider $packs,
        private PackExporter $exporter,
    ) {
    }

    #[Route('/api/admin/packs/{id}/export', name: 'api_admin_pack_export', methods: ['GET'])]
    public function __invoke(string $id): StreamedResponse
    {
        $pack = $this->packs->pack($id);
        $path = $this->exporter->export($pack);
        $response = new StreamedResponse(static function () use ($path): void {
            readfile($path);
            @unlink($path);
        }, headers: [
            'Content-Type' => 'application/zip',
            'Content-Length' => (string) filesize($path),
            'Content-Disposition' => HeaderUtils::makeDisposition(ResponseHeaderBag::DISPOSITION_ATTACHMENT, PackExporter::fileName($pack), 'pack'.PackBundle::EXTENSION),
        ]);
        $response->setPrivate();

        return $response;
    }
}
