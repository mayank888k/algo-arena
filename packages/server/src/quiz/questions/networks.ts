import type { QuizQuestion } from "../types.js";

/** 36 computer-networking questions: 12 easy, 12 medium, 12 hard. */
export const NETWORK_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "net-e-01",
    topic: "networks",
    difficulty: "easy",
    prompt: "Which port does HTTPS use by default?",
    options: ["80", "443", "22", "53"],
    answer: 1,
    explanation: "HTTPS is HTTP over TLS and conventionally listens on TCP port 443; HTTP uses 80.",
  },
  {
    id: "net-e-02",
    topic: "networks",
    difficulty: "easy",
    prompt: "What is the main purpose of DNS?",
    options: [
      "Translate hostnames into IP addresses",
      "Encrypt web traffic",
      "Assign MAC addresses",
      "Route packets between autonomous systems",
    ],
    answer: 0,
    explanation:
      "DNS is a distributed naming system that resolves names such as example.com to addresses and other records.",
  },
  {
    id: "net-e-03",
    topic: "networks",
    difficulty: "easy",
    prompt: "What does an IP address identify?",
    options: ["A network interface", "A process", "A user account", "A file"],
    answer: 0,
    explanation:
      "An IP address is assigned to an interface and is used to route packets toward that interface.",
  },
  {
    id: "net-e-04",
    topic: "networks",
    difficulty: "easy",
    prompt: "At which OSI layer do MAC addresses operate?",
    options: ["Application", "Transport", "Data link", "Network"],
    answer: 2,
    explanation: "MAC addresses are layer-2 (data link) identifiers used on a local link.",
  },
  {
    id: "net-e-05",
    topic: "networks",
    difficulty: "easy",
    prompt: "What is the main role of a router?",
    options: [
      "Forward packets between different networks",
      "Store web pages",
      "Resolve domain names",
      "Assign process IDs",
    ],
    answer: 0,
    explanation: "A router uses IP addresses and a routing table to move packets between networks.",
  },
  {
    id: "net-e-06",
    topic: "networks",
    difficulty: "easy",
    prompt: "A switch forwarding frames by MAC address operates primarily at which layer?",
    options: ["Network", "Data link", "Transport", "Application"],
    answer: 1,
    explanation: "Layer-2 switches learn MAC addresses and forward Ethernet frames within a LAN.",
  },
  {
    id: "net-e-07",
    topic: "networks",
    difficulty: "easy",
    prompt: "Which transport protocol provides reliable, ordered delivery?",
    options: ["UDP", "TCP", "ICMP", "ARP"],
    answer: 1,
    explanation:
      "TCP uses sequence numbers, acknowledgements, and retransmissions to provide a reliable byte stream.",
  },
  {
    id: "net-e-08",
    topic: "networks",
    difficulty: "easy",
    prompt: "Which protocol does the `ping` command use?",
    options: ["TCP", "UDP", "ICMP", "BGP"],
    answer: 2,
    explanation: "ping sends ICMP echo requests and reports echo replies and round-trip time.",
  },
  {
    id: "net-e-09",
    topic: "networks",
    difficulty: "easy",
    prompt: "How many layers are in the OSI reference model?",
    options: ["4", "5", "7", "9"],
    answer: 2,
    explanation:
      "The OSI model has seven layers: physical, data link, network, transport, session, presentation, application.",
  },
  {
    id: "net-e-10",
    topic: "networks",
    difficulty: "easy",
    prompt: "What does DHCP primarily provide to a host?",
    options: [
      "An IP address and related network settings",
      "A domain name certificate",
      "A MAC address",
      "A routing protocol",
    ],
    answer: 0,
    explanation:
      "DHCP leases an IP address, subnet mask, default gateway, and DNS servers to clients.",
  },
  {
    id: "net-e-11",
    topic: "networks",
    difficulty: "easy",
    prompt: "HTTP is an example of which kind of protocol?",
    options: ["Application-layer", "Transport-layer", "Link-layer", "Physical-layer"],
    answer: 0,
    explanation: "HTTP defines request/response semantics used by applications over a transport.",
  },
  {
    id: "net-e-12",
    topic: "networks",
    difficulty: "easy",
    prompt: "What is a default gateway used for?",
    options: [
      "Sending traffic to destinations outside the local subnet",
      "Resolving DNS names",
      "Encrypting all traffic",
      "Assigning MAC addresses",
    ],
    answer: 0,
    explanation:
      "When no local route matches, the host sends the packet to its default gateway router.",
  },

  // Medium
  {
    id: "net-m-01",
    topic: "networks",
    difficulty: "medium",
    prompt: "What is the correct order of a TCP three-way handshake?",
    options: ["SYN, SYN-ACK, ACK", "ACK, SYN, SYN-ACK", "SYN, ACK, FIN", "SYN-ACK, SYN, ACK"],
    answer: 0,
    explanation:
      "The client sends SYN, the server replies SYN-ACK, and the client completes with ACK.",
  },
  {
    id: "net-m-02",
    topic: "networks",
    difficulty: "medium",
    prompt: "Why is UDP often chosen for live voice or video?",
    options: [
      "Low overhead and no retransmission delays",
      "It guarantees delivery order",
      "It encrypts payloads automatically",
      "It performs congestion control",
    ],
    answer: 0,
    explanation:
      "Real-time media prefers timely delivery; retransmitting late packets is usually worse than dropping them.",
  },
  {
    id: "net-m-03",
    topic: "networks",
    difficulty: "medium",
    prompt: "Which three guarantees does TLS provide?",
    options: [
      "Confidentiality, integrity, and authentication",
      "Compression, caching, and routing",
      "NAT, DHCP, and DNS",
      "Load balancing, firewalling, and sharding",
    ],
    answer: 0,
    explanation:
      "TLS encrypts data, detects tampering, and authenticates the server (optionally the client) via certificates.",
  },
  {
    id: "net-m-04",
    topic: "networks",
    difficulty: "medium",
    prompt: "What does NAT do?",
    options: [
      "Translates private addresses to a public address (and back)",
      "Assigns domain names",
      "Encrypts DNS queries",
      "Chooses the shortest path",
    ],
    answer: 0,
    explanation:
      "Network address translation rewrites addresses/ports so many private hosts can share a public IP.",
  },
  {
    id: "net-m-05",
    topic: "networks",
    difficulty: "medium",
    prompt: "How many total IPv4 addresses are in a /24 network?",
    options: ["64", "128", "256", "512"],
    answer: 2,
    explanation:
      "A /24 leaves 8 host bits, so 2^8 = 256 addresses; typically 254 are usable after network/broadcast.",
  },
  {
    id: "net-m-06",
    topic: "networks",
    difficulty: "medium",
    prompt: "What does a DNS AAAA record contain?",
    options: ["An IPv6 address", "An IPv4 address", "A mail server", "A text note"],
    answer: 0,
    explanation: "A records map names to IPv4 addresses; AAAA records map names to IPv6 addresses.",
  },
  {
    id: "net-m-07",
    topic: "networks",
    difficulty: "medium",
    prompt: "What does HTTP status 404 mean?",
    options: ["Not found", "Internal server error", "Moved permanently", "Unauthorized"],
    answer: 0,
    explanation:
      "4xx codes are client-side errors; 404 says the requested resource does not exist.",
  },
  {
    id: "net-m-08",
    topic: "networks",
    difficulty: "medium",
    prompt: "What does HTTP status 301 indicate?",
    options: [
      "The resource moved permanently",
      "The request succeeded with a new body",
      "The server is overloaded",
      "Authentication is required",
    ],
    answer: 0,
    explanation:
      "301 is a permanent redirect; clients and caches may update references to the new URL.",
  },
  {
    id: "net-m-09",
    topic: "networks",
    difficulty: "medium",
    prompt: "What does ARP resolve on a local IPv4 network?",
    options: [
      "IP address to MAC address",
      "MAC address to IP address",
      "Name to IP address",
      "Port to process",
    ],
    answer: 0,
    explanation: "ARP broadcasts a request for the MAC address owning a given local IPv4 address.",
  },
  {
    id: "net-m-10",
    topic: "networks",
    difficulty: "medium",
    prompt: "What is TCP congestion control trying to prevent?",
    options: [
      "Overloading the network with too much in-flight data",
      "Duplicate MAC addresses",
      "DNS cache poisoning",
      "TLS certificate expiry",
    ],
    answer: 0,
    explanation: "Congestion windows and backoff adapt sending rate to available network capacity.",
  },
  {
    id: "net-m-11",
    topic: "networks",
    difficulty: "medium",
    prompt: "What advantage does a layer-7 load balancer have over a layer-4 one?",
    options: [
      "It can route based on HTTP host, path, or headers",
      "It cannot inspect requests",
      "It only works with UDP",
      "It replaces DNS",
    ],
    answer: 0,
    explanation:
      "L7 proxies understand application protocols, enabling path/host routing and content-aware policies.",
  },
  {
    id: "net-m-12",
    topic: "networks",
    difficulty: "medium",
    prompt: "What is a VLAN?",
    options: [
      "A logically separated layer-2 broadcast domain",
      "A type of public IP range",
      "A DNS zone",
      "A TLS cipher suite",
    ],
    answer: 0,
    explanation: "VLAN tags let one physical switch carry multiple isolated broadcast domains.",
  },

  // Hard
  {
    id: "net-h-01",
    topic: "networks",
    difficulty: "hard",
    prompt: "How does TCP slow start grow the congestion window?",
    options: [
      "Exponentially, roughly doubling each round trip until a threshold",
      "Linearly by one segment per round trip from the start",
      "It stays fixed until timeout",
      "It shrinks on every ACK",
    ],
    answer: 0,
    explanation:
      "Slow start increases cwnd by roughly one segment per ACK, doubling per RTT, then switches to congestion avoidance.",
  },
  {
    id: "net-h-02",
    topic: "networks",
    difficulty: "hard",
    prompt: "What triggers TCP fast retransmit?",
    options: [
      "Three duplicate ACKs for the same segment",
      "A single missing ACK",
      "A DNS timeout",
      "An ICMP redirect",
    ],
    answer: 0,
    explanation:
      "Three duplicate ACKs suggest one lost segment while later segments arrive, so TCP retransmits without waiting for a full timeout.",
  },
  {
    id: "net-h-03",
    topic: "networks",
    difficulty: "hard",
    prompt: "Which protocol exchanges routes between autonomous systems on the Internet?",
    options: ["OSPF", "BGP", "RIP", "ARP"],
    answer: 1,
    explanation:
      "BGP is the inter-domain path-vector protocol that carries reachability between autonomous systems.",
  },
  {
    id: "net-h-04",
    topic: "networks",
    difficulty: "hard",
    prompt:
      "Which interior gateway protocol builds a link-state database and runs Dijkstra's algorithm?",
    options: ["BGP", "OSPF", "DHCP", "TLS"],
    answer: 1,
    explanation:
      "OSPF floods link-state advertisements so each router can compute shortest paths with Dijkstra.",
  },
  {
    id: "net-h-05",
    topic: "networks",
    difficulty: "hard",
    prompt: "Which statement about QUIC is correct?",
    options: [
      "It runs over UDP and integrates TLS 1.3",
      "It runs over TCP and replaces TLS",
      "It is a link-layer protocol",
      "It cannot multiplex streams",
    ],
    answer: 0,
    explanation:
      "QUIC provides encrypted, multiplexed streams over UDP with TLS 1.3 built into the handshake.",
  },
  {
    id: "net-h-06",
    topic: "networks",
    difficulty: "hard",
    prompt: "How many bits are in an IPv6 address?",
    options: ["32", "64", "128", "256"],
    answer: 2,
    explanation: "IPv6 uses 128-bit addresses, usually written as eight groups of four hex digits.",
  },
  {
    id: "net-h-07",
    topic: "networks",
    difficulty: "hard",
    prompt: "What is path MTU discovery used for?",
    options: [
      "Finding the largest packet size that avoids fragmentation along a path",
      "Discovering the DNS resolver",
      "Choosing a TLS cipher",
      "Assigning VLAN IDs",
    ],
    answer: 0,
    explanation:
      "PMTUD probes the path with the DF flag so senders can size packets to the smallest link MTU.",
  },
  {
    id: "net-h-08",
    topic: "networks",
    difficulty: "hard",
    prompt: "What does a DNS record's TTL control?",
    options: [
      "How long resolvers may cache the record",
      "The domain's registration length",
      "The TLS certificate lifetime",
      "The TCP port",
    ],
    answer: 0,
    explanation: "TTL bounds cache freshness; short TTLs aid fast changes but increase query load.",
  },
  {
    id: "net-h-09",
    topic: "networks",
    difficulty: "hard",
    prompt: "What is anycast addressing?",
    options: [
      "The same IP advertised from multiple locations, routed to the nearest",
      "A packet sent to every host",
      "An address reserved for loopback",
      "A broadcast to one subnet",
    ],
    answer: 0,
    explanation:
      "Anycast lets routing deliver each client to a topologically near instance, commonly used by DNS and CDNs.",
  },
  {
    id: "net-h-10",
    topic: "networks",
    difficulty: "hard",
    prompt: "What does HTTP/2 multiplexing improve over HTTP/1.1?",
    options: [
      "Multiple streams share one connection without head-of-line blocking at the HTTP layer",
      "It removes the need for TLS",
      "It uses UDP instead of TCP",
      "It eliminates headers",
    ],
    answer: 0,
    explanation:
      "HTTP/2 interleaves frames from many streams over one TCP connection, avoiding HTTP/1.1 request queueing (though TCP-level HOL remains).",
  },
  {
    id: "net-h-11",
    topic: "networks",
    difficulty: "hard",
    prompt: "In a typical TLS 1.3 handshake, what happens after the asymmetric key exchange?",
    options: [
      "Both sides derive shared symmetric keys for fast bulk encryption",
      "The server sends its password",
      "The connection reverts to plaintext",
      "DNS is re-resolved",
    ],
    answer: 0,
    explanation:
      "Key exchange authenticates the peers and establishes shared secrets; record traffic then uses symmetric AEAD ciphers.",
  },
  {
    id: "net-h-12",
    topic: "networks",
    difficulty: "hard",
    prompt: "What is route aggregation (CIDR summarization)?",
    options: [
      "Advertising one larger prefix that covers several smaller ones",
      "Splitting one prefix into many",
      "Encrypting routing updates",
      "Assigning IPs by DHCP",
    ],
    answer: 0,
    explanation:
      "Aggregation shrinks routing tables by replacing contiguous prefixes with a single supernet advertisement.",
  },
];
