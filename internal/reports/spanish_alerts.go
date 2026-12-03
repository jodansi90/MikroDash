package reports

import (
	"regexp"
	"strings"
	"time"
)

// These templates match text created by MikroDash. Details supplied by a
// provider or by the operator retain their original wording and identifiers.
type alertTranslation struct {
	pattern *regexp.Regexp
	text    string
}

func alertRule(pattern, text string) alertTranslation {
	return alertTranslation{regexp.MustCompile("^" + pattern + "$"), text}
}

var alertTranslations = map[string][]alertTranslation{
	"router_offline": {
		alertRule("The router is not responding", "El router no responde"),
		alertRule("The router is reachable again", "El router vuelve a responder"),
	},
	"interface_down": {
		alertRule("(.+) went down", "$1 se desconectó"),
		alertRule("(.+) came up", "$1 se reconectó"),
	},
	"ping_loss": {
		alertRule(`Ping loss to (.+) is ([\d.]+)%`, "Pérdida de ping hacia $1: $2 %"),
		alertRule("Ping to (.+) restored", "Se restableció el ping hacia $1"),
	},
	"high_cpu": {
		alertRule(`CPU at ([\d.]+)%`, "Uso de CPU del $1 %"),
		alertRule(`CPU back to ([\d.]+)% \(below threshold\)`, "El uso de CPU volvió al $1 % (por debajo del umbral)"),
	},
	"vpn_disconnected": {
		alertRule("VPN peer (.+) disconnected", "El par VPN $1 se desconectó"),
		alertRule("VPN peer (.+) connected", "El par VPN $1 se conectó"),
	},
	"host_down": {
		alertRule("NetWatch host (.+) is unreachable", "El destino de NetWatch $1 no responde"),
		alertRule("NetWatch host (.+) was unreachable", "El destino de NetWatch $1 dejó de responder"),
		alertRule("NetWatch host (.+) is reachable(?: again)?", "El destino de NetWatch $1 responde"),
	},
	"routeros_update": {
		alertRule(`RouterOS (.+) is available \(running (.+)\)`, "RouterOS $1 está disponible (versión instalada: $2)"),
		alertRule(`RouterOS is up to date \((.+)\)`, "RouterOS está al día ($1)"),
	},
	"bgp_peer_down": {
		alertRule(`BGP peer (.+) left established \((.+)\)`, "El par BGP $1 perdió la sesión ($2)"),
		alertRule("BGP peer (.+) is established", "La sesión con el par BGP $1 está establecida"),
	},
	"bgp_prefix_change": {
		alertRule(`(.+): ([+-][\d.]+) prefixes \((.+)\)`, "$1: $2 prefijos ($3)"),
		alertRule(`(.+): prefix count steady at ([\d.]+)`, "$1: el número de prefijos se estabilizó en $2"),
	},
	"bgp_session_flapping": {
		alertRule("BGP session (.+) is flapping", "La sesión BGP $1 presenta cambios repetidos de estado"),
		alertRule("BGP session (.+) has stopped flapping", "La sesión BGP $1 se estabilizó"),
	},
	"bgp_hold_timer_warning": {
		alertRule(`(.+): hold-time=([\d.]+)s, keepalive=0`, "$1: tiempo de espera de $2 s, intervalo de mantenimiento de 0 s"),
		alertRule("(.+): hold timer no longer misconfigured", "Se corrigió el temporizador de espera de $1"),
	},
	"device_absent": {
		alertRule("(.+) is gone from Wi-Fi and ARP", "$1 dejó de aparecer en Wi-Fi y ARP"),
		alertRule("(.+) is on the network again", "$1 volvió a la red"),
	},
	"domain_routing_down": {
		alertRule("Domain-routed traffic has its route again", "Se restableció la ruta del tráfico por dominio"),
		alertRule("No enabled mangle rule marks routing for (.+)", "No hay una regla Mangle activa para marcar el enrutamiento de $1"),
		alertRule("No active route in (.+) for traffic to (.+)", "No hay ruta activa en $1 para el tráfico hacia $2"),
	},
}

var (
	netwatchRecovery = regexp.MustCompile(`^NetWatch host (.+) is reachable again \(the router saw it return at (.+)\)$`)
	routerClock      = regexp.MustCompile(`\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$`)
	heldThreshold    = regexp.MustCompile(` \(at or above ([\d.]+)% for (\d+) s\)$`)
)

func spanishAlertDetail(kind, detail string) string {
	if kind == "host_down" {
		if recovery := netwatchRecovery.FindStringSubmatch(detail); recovery != nil {
			when := routerClock.ReplaceAllStringFunc(recovery[2], func(clock string) string {
				seconds := strings.Count(clock, ":") == 2
				layout := "15:04"
				if seconds {
					layout += ":05"
				}
				t, err := time.Parse(layout, clock)
				if err != nil {
					return clock
				}
				return SpanishClock(t, seconds)
			})
			return "El destino de NetWatch " + recovery[1] + " volvió a responder. Fecha y hora en el router: " + when
		}
	}
	if kind == "routeros_updated" {
		kind = "routeros_update"
	}
	base, suffix := detail, ""
	if kind == "high_cpu" || kind == "ping_loss" {
		if loc := heldThreshold.FindStringIndex(detail); loc != nil {
			base = detail[:loc[0]]
			suffix = heldThreshold.ReplaceAllString(detail[loc[0]:], " (al menos $1 % durante $2 s)")
		}
	}
	for _, rule := range alertTranslations[kind] {
		if rule.pattern.MatchString(base) {
			return rule.pattern.ReplaceAllString(base, rule.text) + suffix
		}
	}
	return detail
}
