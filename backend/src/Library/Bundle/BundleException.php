<?php

declare(strict_types=1);

namespace App\Library\Bundle;

/** A pack bundle that can't be read or imported; the message says what to fix, in the admin's words. */
final class BundleException extends \RuntimeException
{
}
