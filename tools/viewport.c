/* Preserve the non-plot layers in a LibreDWG 0.15 conversion.
   Standalone utility. Pass a DWG input, a NEW output filename, then
   the hexadecimal handles of the layer records to make non-plotting.
   Only operates on the R2013 teaching drawing. */
#include <dwg.h>
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    Dwg_Data doc = {0};
    if (argc < 4) return 1;
    int error = dwg_read_file(argv[1], &doc);
    if (error >= DWG_ERR_CRITICAL || doc.header.version != R_2013) return 2;

    unsigned changed = 0;
    for (unsigned i = 0; i < doc.num_objects; ++i) {
        Dwg_Object *obj = &doc.object[i];
        if (obj->fixedtype != DWG_TYPE_LAYER) continue;
        for (int j = 3; j < argc; ++j) {
            if (obj->handle.value != strtoull(argv[j], NULL, 16)) continue;
            Dwg_Object_LAYER *layer = obj->tio.object->tio.LAYER;
            layer->plotflag = 0;
            ++changed;
        }
    }
    if (changed != (unsigned)(argc - 3)) return 3;
    error = dwg_write_file(argv[2], &doc);
    dwg_free(&doc);
    return error >= DWG_ERR_CRITICAL ? 4 : 0;
}
