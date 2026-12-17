"""Reject arm64 iPhone builds whose ivars overlap the NSObject header."""
from struct import unpack_from


def check_layout(binary):
    # The arm64 Mach-O __objc_ivar section contains 32-bit byte offsets.
    magic, cpu = unpack_from('<II', binary)
    if (magic, cpu) != (0xfeedfacf, 0x0100000c):
        raise ValueError('expected an arm64 Mach-O executable')
    pos = 32
    for _ in range(unpack_from('<I', binary, 16)[0]):
        command, size = unpack_from('<II', binary, pos)
        if command == 0x19:  # LC_SEGMENT_64
            for index in range(unpack_from('<I', binary, pos + 64)[0]):
                section = pos + 72 + 80 * index
                if binary[section:section+16].rstrip(b'\0') != b'__objc_ivar':
                    continue
                length, offset = unpack_from('<QI', binary, section + 40)
                if not length or length % 4:
                    raise ValueError('invalid Objective-C ivar section')
                offsets = unpack_from(f'<{length // 4}I', binary, offset)
                if min(offsets) < 8:
                    raise ValueError(f'ivar overlaps NSObject class pointer: {offsets}')
                return offsets
        pos += size
    raise ValueError('missing Objective-C ivar offsets')


if __name__ == '__main__':
    from sys import argv
    from zipfile import ZipFile
    with ZipFile(argv[1]) as archive:
        print('arm64 ivar offsets:', check_layout(archive.read('Payload/Opennote.app/Opennote')))
