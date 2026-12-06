# Lanceur utilisé pour fabriquer le .exe
import multiprocessing

if __name__ == "__main__":
    multiprocessing.freeze_support()
    from aim_analyzer.main import main
    main()
