import { useSeoMeta } from '@unhead/react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Status = 'done' | 'partial' | 'gap' | 'added';

interface ParityRow {
  area: string;
  jsxposedx: string;
  web: string;
  status: Status;
  note?: string;
}

const STATUS_LABEL: Record<Status, string> = {
  done: 'Real',
  partial: 'Parcial',
  gap: 'Brecha',
  added: 'Añadido',
};

const rows: ParityRow[] = [
  {
    area: 'Xposed / LSPosed / Vector',
    jsxposedx: 'Módulo con shells api100 (legacy) y api101, hook core compartido, registro LSPosed.',
    web: 'Dos variantes conmutables: API 82 legacy (MainHook + xposed_init) y API 102 moderna (ModernHook + META-INF/xposed/java_init.list). LSPosed 2.x y Vector cargan la que corresponda.',
    status: 'done',
    note: 'Alterna con: npm run xposed:api102 · npm run xposed:legacy',
  },
  {
    area: 'Vector',
    jsxposedx: 'No lo menciona (anterior a la renombración).',
    web: 'Detectado automáticamente; el módulo API 82 es soportado por Vector v2.x.',
    status: 'done',
  },
  {
    area: 'Hooks de Quick Functions',
    jsxposedx: '9 funciones (injectTip, removeScreenshotDetection, removeDialogs, removeCaptureDetection, modifiedVersion, hideXposed, hideRoot, hideApps, algorithmicTracking).',
    web: 'Las 9 son reales e implementadas en MainHook (API 82) y ModernHook (API 102): injectTip, removeScreenshotDetection, removeDialogs, removeCaptureDetection, modifiedVersion, hideXposed, hideRoot, hideApps y algorithmicTracking.',
    status: 'done',
  },
  {
    area: 'Puente nativo',
    jsxposedx: 'Pigeon (Dart ↔ Kotlin) con generación de código.',
    web: 'Plugins Capacitor nativos (PrivilegesPlugin, XposedStatusPlugin) + archivos de estado/configuración.',
    status: 'done',
  },
  {
    area: 'Frida',
    jsxposedx: 'Gestión de scripts, spawn/attach, módulo jsxposedx-frida, adb embebido.',
    web: 'Control real de frida-server (start/stop/status) con root/Shizuku; instalación de frida-server desde la toolchain; scripts y bundles vía Termux/IA.',
    status: 'partial',
  },
  {
    area: 'Termux',
    jsxposedx: 'No incluido.',
    web: 'Ejecución nativa dentro de Termux mediante RunCommandService (Termux:Tasker).',
    status: 'added',
  },
  {
    area: 'IA',
    jsxposedx: 'Canal AI del autor configurable a terceros.',
    web: 'BYOK (OpenAI/Anthropic/custom) con tool calling real: ejecuta comandos privilegiados, Termux, toolchain, hooks y Frida.',
    status: 'added',
  },
  {
    area: 'Skills / MCP',
    jsxposedx: 'No incluido.',
    web: 'Skills en texto/markdown/yaml/json importables por JSON o URL; MCP bidireccional con manifiesto agent.json.',
    status: 'added',
  },
  {
    area: 'Análisis SO',
    jsxposedx: 'ELF Info, Exports, Imports, JNI, Strings, Sections.',
    web: 'Disponible vía Termux (readelf/objdump/strings) y impulsado por la IA; sin visor dedicado.',
    status: 'partial',
  },
  {
    area: 'Overlay sobre otras apps',
    jsxposedx: 'flutter_overlay_window (ventanas flotantes).',
    web: 'No disponible en WebView/Capacitor.',
    status: 'gap',
  },
  {
    area: 'Desktop (Windows/macOS/Linux)',
    jsxposedx: 'Consola de control remoto del dispositivo.',
    web: 'No incluida; la web/app móvil son el control.',
    status: 'gap',
  },
  {
    area: 'ADB',
    jsxposedx: 'adb embebido (incluido en macOS).',
    web: 'Herramienta verificable/instalable desde la toolchain; ejecutable con privilegios.',
    status: 'partial',
  },
  {
    area: 'Build flavors',
    jsxposedx: 'api100 / api101, scripts PowerShell y shell.',
    web: 'Capacitor: npm run cap:add:android && npm run android:apk.',
    status: 'done',
  },
];

const statusClass: Record<Status, string> = {
  done: 'default',
  partial: 'secondary',
  gap: 'destructive',
  added: 'outline',
};

export function Parity() {
  useSeoMeta({
    title: 'Parity — JsxposedX Web vs JsxposedX',
    description:
      'Feature-by-feature comparison between the original JsxposedX Android app and JsxposedX Web, including Xposed/LSPosed, Vector, Frida, Termux, AI and skills.',
  });

  const done = rows.filter((row) => row.status === 'done' || row.status === 'added').length;

  return (
    <div className="container py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Parity with JsxposedX</h1>
        <p className="text-sm text-muted-foreground">
          Reverse-engineering checklist of the original Flutter app versus this build.{' '}
          <Badge variant="secondary">{done}/{rows.length} cubiertos</Badge>
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Feature comparison</CardTitle>
          <CardDescription>
            Real = implementado y funcional · Parcial = base real con trabajo pendiente ·
            Brecha = no disponible · Añadido = mejora sobre el original.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {rows.map((row) => (
            <div
              key={row.area}
              className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[180px_1fr_1fr_auto]"
            >
              <div className="font-medium">{row.area}</div>
              <div className="text-xs text-muted-foreground">{row.jsxposedx}</div>
              <div className="text-xs">{row.web}</div>
              <Badge variant={statusClass[row.status] as 'default'} className="h-fit">
                {STATUS_LABEL[row.status]}
              </Badge>
              {row.note && (
                <p className="text-xs text-muted-foreground sm:col-span-4">{row.note}</p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/projects?tab=quick">
          <Button variant="outline">Abrir Quick Functions</Button>
        </Link>
        <Link to="/settings?tab=llm">
          <Button variant="outline">Configurar LLM</Button>
        </Link>
        <Link to="/">
          <Button variant="ghost">Volver al Home</Button>
        </Link>
      </div>
    </div>
  );
}

export default Parity;
