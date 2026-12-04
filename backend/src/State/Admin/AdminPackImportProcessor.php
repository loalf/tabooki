<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\ApiResource\Admin\AdminImportResult;
use App\Library\Bundle\BundleException;
use App\Library\Bundle\PackBundle;
use App\Library\Bundle\PackImporter;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;

/**
 * A pack bundle uploaded to the back office (a "file" field): as a new pack, or into the pack of
 * the URL (docs/RECIPE-PACKS.md, "Pack bundles").
 *
 * @implements ProcessorInterface<mixed, AdminImportResult>
 */
final readonly class AdminPackImportProcessor implements ProcessorInterface
{
    public function __construct(
        private AdminPackProvider $provider,
        private PackImporter $importer,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): AdminImportResult
    {
        $request = $context['request'] ?? null;
        $file = $request instanceof Request ? $request->files->get('file') : null;
        if (!$file instanceof UploadedFile) {
            // Over post_max_size, PHP drops the whole body: the request had a file, it was too big.
            $length = $request instanceof Request ? $request->server->getInt('CONTENT_LENGTH') : 0;
            throw new UnprocessableEntityHttpException($length > 0 ? 'The file is larger than the server takes (PHP\'s post_max_size).' : 'Send the pack bundle as a "file" field.');
        }
        if (!$file->isValid()) {
            throw new UnprocessableEntityHttpException(\UPLOAD_ERR_INI_SIZE === $file->getError() || \UPLOAD_ERR_FORM_SIZE === $file->getError() ? 'The file is larger than the server takes (PHP\'s upload_max_filesize).' : 'The file didn\'t arrive: try again.');
        }

        try {
            $bundle = PackBundle::read($file->getPathname());
            $result = 'admin_pack_import_into' === $operation->getName()
                ? $this->importer->update($this->provider->pack($uriVariables['id'] ?? null), $bundle)
                : $this->importer->import($bundle);
        } catch (BundleException $e) {
            throw new UnprocessableEntityHttpException($e->getMessage(), $e);
        }

        return AdminImportResult::of($result, $this->provider->detail($result->pack));
    }
}
