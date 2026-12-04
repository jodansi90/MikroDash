import { pageTitle } from './gen/pages';
import { language } from './language';

const titles = new Map<string, string>(Object.entries({
  "address-lists": "Listas de direcciones",
  "ai-agent": "Agente de IA",
  "apps": "Uso de aplicaciones",
  "arp": "Vecinos",
  "clients": "Clientes",
  "audit-trail": "Registro de auditoría",
  "backups": "Copias de seguridad",
  "bandwidth": "Ancho de banda",
  "bridges": "Puentes",
  "certificates": "Certificados",
  "clock": "Reloj",
  "config-management": "Gestión de configuración",
  "connections": "Conexiones",
  "containers": "Contenedores",
  "dashboard": "Panel",
  "devices": "Dispositivos",
  "dhcp-clients": "Clientes DHCP",
  "dhcp-servers": "Servidores DHCP",
  "files": "Archivos",
  "firewall": "Cortafuegos",
  "interface-lists": "Listas de interfaz",
  "ip-addresses": "Direcciones IP",
  "ip-pools": "Grupos de direcciones IP",
  "ip-services": "Servicios",
  "logging": "Configuración de registros",
  "logs": "Registros",
  "network-topology": "Topología de red",
  "ntp-client": "Cliente NTP",
  "packages": "Paquetes",
  "pppoe-clients": "Clientes PPPoE",
  "queues": "Colas",
  "reports": "Informes",
  "routing": "Enrutamiento",
  "routing-rules": "Reglas de enrutamiento",
  "routing-tables": "Tablas de enrutamiento",
  "scheduler": "Programador de tareas",
  "security-scan": "Auditoría de seguridad",
  "settings": "Configuración",
  "tools-btest": "Prueba de ancho de banda",
  "tools-sniffer": "Captura de paquetes",
  "users": "Usuarios",
  "wifi-clients": "Clientes Wifi",
  "wifi-map": "Mapa Wifi",
  "wifi-networks": "Redes Wifi"
}));

export function localizedPageTitle(key: string): string {
  return (language() === 'es' ? titles.get(key) : undefined) || pageTitle(key);
}

export function localizeNavigation(): void {
  if (language() !== 'es') return;
  document.querySelectorAll<HTMLElement>('.nav-item[data-page]').forEach((item) => {
    const label = item.querySelector('.nav-label');
    if (label && item.dataset.page) label.textContent = localizedPageTitle(item.dataset.page);
  });
}
