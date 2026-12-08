/* Offline demo quiz (networking basics), used when no API key is set. */
window.DEMO_QUIZ = {
  topic: "Networking basics (demo)",
  questions: [
    {
      question: "How many usable host addresses does a /26 IPv4 subnet have?",
      options: ["64", "62", "30", "126"],
      answer: 1,
      explanation: "A /26 leaves 6 host bits: 2^6 = 64 addresses. The network and broadcast addresses are not usable, so 64 − 2 = 62 hosts."
    },
    {
      question: "Which OSI layer does a classic switch mainly work on?",
      options: ["Layer 1 – Physical", "Layer 2 – Data Link", "Layer 3 – Network", "Layer 4 – Transport"],
      answer: 1,
      explanation: "A switch forwards frames based on MAC addresses, which belong to layer 2. Layer 3 switches also route, but the classic switch is a layer 2 device."
    },
    {
      question: "Which protocol automatically assigns IP addresses to clients in a network?",
      options: ["DNS", "ARP", "DHCP", "ICMP"],
      answer: 2,
      explanation: "DHCP (Dynamic Host Configuration Protocol) hands out IP address, subnet mask, gateway and DNS server. DNS resolves names, ARP maps IP to MAC, ICMP is used e.g. by ping."
    },
    {
      question: "What is the default port for HTTPS?",
      options: ["80", "22", "443", "8080"],
      answer: 2,
      explanation: "HTTPS uses TCP port 443 by default. Port 80 is plain HTTP, 22 is SSH, 8080 is a common alternative HTTP port."
    },
    {
      question: "Which address is a private IPv4 address according to RFC 1918?",
      options: ["172.20.5.10", "8.8.8.8", "100.64.0.1", "192.169.1.1"],
      answer: 0,
      explanation: "RFC 1918 private ranges are 10.0.0.0/8, 172.16.0.0/12 (172.16–172.31) and 192.168.0.0/16. 172.20.5.10 lies in 172.16.0.0/12. 100.64.0.0/10 is carrier-grade NAT space, not RFC 1918."
    },
    {
      question: "Which Linux command shows the IP addresses of the network interfaces?",
      options: ["ip addr", "ls -ip", "netstat -r", "ping -a"],
      answer: 0,
      explanation: "`ip addr` (or `ip a`) lists interfaces and their addresses. `netstat -r` shows the routing table; `ifconfig` is the older tool."
    }
  ]
};
